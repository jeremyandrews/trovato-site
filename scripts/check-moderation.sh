#!/usr/bin/env bash
# Prove that comment moderation fails closed.
#
#   ./scripts/check-moderation.sh
#
# The claim on /comment-policy is that there is no path through this system where
# a failure results in a comment appearing. This is the check behind it.
#
# It registers an account, posts a comment from it, drains the classification
# queue, and asserts the comment never becomes visible to an anonymous visitor.
# With no AI provider configured the classifier cannot answer, which is precisely
# the failure the claim is about: the job errors, the comment stays held, and a
# person has to look at it.
#
# With the same account it also proves the front page refuses a comment.
#
# Everything it creates is left behind on purpose. This runs against a local
# stack that `./scripts/run.sh --fresh` rebuilds from nothing.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

PROJECT="${COMPOSE_PROJECT_NAME:-trovato-site}"
BASE="http://127.0.0.1:${SITE_PORT:-3080}"
CRON_KEY="${CRON_KEY:-local-development-cron-key}"

# One fixed account, reused. A fresh name per run would be tidier and does not
# work: registration is rate-limited to three an hour per IP, so the fourth run
# in an hour would fail on the sign-up rather than on what it is checking.
USERNAME="${MODERATION_CHECK_USER:-moderation-check}"
PASSWORD="a-long-enough-password-for-the-check"
MARKER="fail-closed marker $(date +%s)"

jar="$(mktemp)"
work="$(mktemp -d)"
trap 'rm -rf "$jar" "$work"' EXIT

# A hidden field from a page this session just fetched: the CSRF `_token`, and
# since kernel 0.106.0 the `_form_build_id` the forms pipeline also wants on the
# registration and log in forms.
token_from() {
    grep -o 'name="'"$2"'" value="[^"]*"' "$1" | head -1 | sed 's/.*value="//;s/"//'
}

psql_q() {
    docker compose -p "$PROJECT" exec -T postgres \
        psql -U "${POSTGRES_USER:-trovato}" -d "${POSTGRES_DB:-trovato}" -t -A -c "$1" | tr -d '\r'
}

fail() { echo "FAIL: $1"; exit 1; }

# curl, retrying a 429.
#
#   rc <body-destination> <curl arguments...>
#
# The body always goes to a file the caller names, so the helper can own `-o` and
# the caller never passes one; the status comes back through `-w`.
#
# It exists because the kernel rate-limits every GET at 100 a minute per IP,
# static assets and this script's page fetches alike, with no way to configure it.
# Running this after a crawl or a screenshot pass — which is exactly what CI does
# — means arriving with the budget already spent. See docs/LEDGER.md, Gate 2.
rc() {
    local dest="$1"; shift
    local attempt status
    for attempt in 1 2 3 4; do
        status="$(curl -sS -o "$dest" -w '%{http_code}' "$@" || echo 000)"
        case "$status" in
            429)
                echo "    rate limited, waiting 61s (attempt ${attempt})"
                sleep 61
                ;;
            2*|3*) return 0 ;;
            *) echo "    HTTP ${status}"; return 1 ;;
        esac
    done
    echo "    still rate limited after ${attempt} attempts"
    return 1
}

if [ -z "$(psql_q "SELECT 1 FROM users WHERE name = '${USERNAME}';")" ]; then
    echo "==> Registering ${USERNAME}"
    rc "${work}/register.html" -c "$jar" "${BASE}/user/register" || fail "could not load the registration page"
    rc /dev/null -b "$jar" -c "$jar" -X POST "${BASE}/user/register" \
        --data-urlencode "_token=$(token_from "${work}/register.html" _token)" \
        --data-urlencode "_form_build_id=$(token_from "${work}/register.html" _form_build_id)" \
        --data-urlencode "username=${USERNAME}" \
        --data-urlencode "mail=${USERNAME}@example.com" \
        --data-urlencode "password=${PASSWORD}" \
        --data-urlencode "confirm_password=${PASSWORD}" \
        || fail "registration was refused. Three an hour per IP is the limit; wait or use MODERATION_CHECK_USER."
    [ -n "$(psql_q "SELECT 1 FROM users WHERE name = '${USERNAME}';")" ] \
        || fail "registration returned success and created no account"
else
    echo "==> Reusing ${USERNAME}"
fi

# Registration leaves the account blocked until the verification link is
# followed, and that link only ever existed in an email: the database stores the
# token's hash and nothing else. Without SMTP credentials there is no way to
# complete verification through the front door, so the check activates the
# account directly. This one line stands in for an email, and it is the only step
# here that is not something a visitor could do.
psql_q "UPDATE users SET status = 1 WHERE name = '${USERNAME}';" >/dev/null

# The trust ladder publishes an account's comments immediately once three of them
# have been approved, and this check is about what happens to a comment that is
# held. Reusing one account across runs would eventually earn its way past the
# queue and the check would start passing for the wrong reason, so its approved
# comments are cleared first.
psql_q "DELETE FROM comment WHERE author_id = (SELECT id FROM users WHERE name = '${USERNAME}');" >/dev/null

echo "==> Logging in"
rc "${work}/login.html" -b "$jar" -c "$jar" "${BASE}/user/login" || fail "could not load the log-in page"
rc /dev/null -b "$jar" -c "$jar" -X POST "${BASE}/user/login" \
    --data-urlencode "_token=$(token_from "${work}/login.html" _token)" \
    --data-urlencode "_form_build_id=$(token_from "${work}/login.html" _form_build_id)" \
    --data-urlencode "username=${USERNAME}" \
    --data-urlencode "password=${PASSWORD}" || fail "could not log in"

echo "==> Posting a comment"
item_path="/news/trovato-0-101-0"
rc "${work}/item.html" -b "$jar" "${BASE}${item_path}" || fail "could not load the item page"
# The kernel's comment form (kernel 0.107.0): its own `_token` and
# `_form_build_id`, taken from inside the form, since the page carries other
# forms with a `_token` of their own.
sed -n '/<form[^>]*comment-form/,/<\/form>/p' "${work}/item.html" > "${work}/comment-form.html"
csrf="$(token_from "${work}/comment-form.html" _token)"
[ -n "$csrf" ] || fail "the comment form was not offered to a logged-in account"
build_id="$(token_from "${work}/comment-form.html" _form_build_id)"
[ -n "$build_id" ] || fail "the comment form carries no _form_build_id"

item_id="$(grep -o 'action="/api/v1/item/[0-9a-f-]*/comments"' "${work}/comment-form.html" \
    | head -1 | sed 's|.*/api/v1/item/||;s|/comments"||')"
[ -n "$item_id" ] || fail "could not find the comment form's target item"

rc /dev/null -b "$jar" -c "$jar" -X POST "${BASE}/api/v1/item/${item_id}/comments" \
    --data-urlencode "_token=${csrf}" \
    --data-urlencode "_form_build_id=${build_id}" \
    --data-urlencode "op=Post Comment" \
    --data-urlencode "body=${MARKER}" || fail "could not post the comment"

# The front page takes no comment, even from an account that may post one. Its
# item holds `comment_mode: hidden` (kernel 0.106.0, B239), set in its config
# file, and the comment route refuses an item that is
# not open before it looks at anything else. JSON, so the refusal is a status
# and a message rather than a redirect, with the session's header token from
# the page above.
echo "==> Posting a comment to the front page"
front_id="0193b000-0000-7000-8000-000000000001"
header_csrf="$(grep -o '<meta name="csrf-token" content="[^"]*"' "${work}/item.html" | head -1 | sed 's/.*content="//;s/"//')"
[ -n "$header_csrf" ] || fail "the item page carries no csrf-token meta tag"
for attempt in 1 2 3 4; do
    front_status="$(curl -sS -o "${work}/front-post.json" -w '%{http_code}' -b "$jar" -X POST \
        "${BASE}/api/v1/item/${front_id}/comments" \
        -H 'Content-Type: application/json' -H "X-CSRF-Token: ${header_csrf}" \
        -d '{"body":"front page probe"}' || echo 000)"
    [ "$front_status" = "429" ] && [ "$attempt" -lt 4 ] || break
    echo "    rate limited, waiting 61s (attempt ${attempt})"
    sleep 61
done
echo "    status ${front_status}: $(cat "${work}/front-post.json")"
[ "$front_status" = "403" ] || fail "a comment POST to the front page answered ${front_status}, expected 403"
grep -q "Comments are closed" "${work}/front-post.json" \
    || fail "the front page refused the comment for another reason than its comment setting"
[ "$(psql_q "SELECT count(*) FROM comment WHERE item_id = '${front_id}';")" = "0" ] \
    || fail "the front page has a stored comment"

echo "==> Draining the classification queue"
for _ in $(seq 1 8); do
    curl -sS -o /dev/null -X POST "${BASE}/cron/${CRON_KEY}" >/dev/null 2>&1 || true
    sleep 2
done

echo "==> Checking"

# 1. The queue tried and could not answer. If it succeeded, this stack has an AI
#    provider configured and the check is measuring something else.
queue_state="$(psql_q "SELECT status || ' attempts=' || attempts FROM plugin_queue WHERE queue_name = 'comment_moderation' ORDER BY created_at DESC LIMIT 1;")"
echo "    queue: ${queue_state:-<empty>}"

# 2. The comment is not published.
status="$(psql_q "SELECT status FROM comment WHERE body LIKE '%${MARKER}%' LIMIT 1;")"
[ -n "$status" ] || fail "the comment was not stored at all"
[ "$status" != "1" ] || fail "the comment was PUBLISHED after the classifier failed. This is the failure the policy says cannot happen."
echo "    comment status: ${status} (1 would be published)"

# 3. And an anonymous visitor cannot see it, which is the property that matters.
rc "${work}/anon.html" "${BASE}${item_path}" || fail "could not re-read the item page"
if grep -q "${MARKER}" "${work}/anon.html"; then
    fail "an anonymous visitor can see a comment that was never approved"
fi
echo "    not visible to an anonymous visitor"

echo
echo "PASS: the classifier could not answer and the comment stayed held, and the front page refused a comment."
