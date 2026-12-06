#!/bin/sh
# Run the kernel's web installer from a script, both steps, and fail loudly.
#
#   sh scripts/install-site.sh BASE ADMIN_USER ADMIN_MAIL ADMIN_PASS SITE_NAME SITE_SLOGAN
#
# POSIX sh on purpose: deploy/k3s/lib.sh pipes this file into the kernel's pod
# (`sh -s`), where there is no bash. INSTALL_CURL_OPTS adds curl options
# (check-production.sh passes --insecure for its self-signed certificate).
#
# Why the forms and not `trovato install`: since kernel 0.106.0 (B83b) each
# installer form carries a CSRF token, `_token`, and a `_form_build_id`, and a
# POST without them is refused. `trovato install` needs no token, but it has no
# slogan, and the slogan is under the wordmark on every page. So this reads
# each form, posts it back with its token in the same session, and checks the
# answer. A step already done is skipped: a form that is not served (the
# installer redirects) is a step behind us.
set -eu

base="$1"
admin_user="$2"
admin_mail="$3"
admin_pass="$4"
site_name="$5"
site_slogan="$6"

jar="$(mktemp)"
page="$(mktemp)"
trap 'rm -f "$jar" "$page"' EXIT

# curl with the session, and any extra options. Word splitting of the options
# is intended. Every call is bounded, so a stalled request fails the install
# rather than hanging it.
# shellcheck disable=SC2086
c() { curl -sS --max-time 60 ${INSTALL_CURL_OPTS:-} -c "$jar" -b "$jar" "$@"; }

# The value of the hidden input NAME in the form saved in $page.
hidden() {
    sed -n "s/.*name=\"$1\" value=\"\([^\"]*\)\".*/\1/p" "$page" | head -n 1
}

# GET PATH into $page. Prints its status and, for a redirect, where it goes,
# as "<status> <location>".
fetch() { c -o "$page" -w '%{http_code} %{redirect_url}' "${base}$1" || echo "000 "; }

# Whether a GET of a step's form says the step is still to do. 200 is a form
# to fill in. A redirect out of /install is a step behind us. A redirect to
# another installer page is an earlier step not done, and anything else (a
# 429, a 500, no answer) is a failure, never taken for "done".
step_state() {
    answer="$(fetch "$1")"
    code="${answer%% *}"
    location="${answer#* }"
    case "$code" in
        200) echo todo ;;
        301 | 302 | 303 | 307 | 308)
            case "${location#"$base"}" in
                /install | /install/*) echo "blocked ${location}" ;;
                *) echo done ;;
            esac
            ;;
        *) echo "failed ${code}" ;;
    esac
}

# POST the form at PATH with its token and the fields given, and require the
# redirect a step that took answers with.
submit() {
    path="$1"
    shift
    token="$(hidden _token)"
    build="$(hidden _form_build_id)"
    if [ -z "$token" ] || [ -z "$build" ]; then
        echo "the form at ${path} carries no _token or _form_build_id" >&2
        exit 1
    fi
    code="$(c -o /dev/null -w '%{http_code}' -X POST "${base}${path}" \
        --data-urlencode "_token=${token}" --data-urlencode "_form_build_id=${build}" "$@" || echo 000)"
    case "$code" in
        301 | 302 | 303 | 307 | 308) ;;
        *)
            echo "the installer refused ${path}: it answered ${code}" >&2
            exit 1
            ;;
    esac
}

# Run one step: fill in its form when it is to do, skip it when it is done,
# and stop on anything else.
step() {
    path="$1"
    label="$2"
    shift 2
    state="$(step_state "$path")"
    case "$state" in
        todo)
            submit "$path" "$@"
            echo "    ${label} done"
            ;;
        done) echo "    (${label} already done)" ;;
        # The installer sends this form to another of its pages: on a rerun
        # after only the administrator step, /install/admin points at
        # /install/site. The step after this one, and the final check, decide.
        blocked*) echo "    (${label}: the installer continues at ${state#blocked })" ;;
        *)
            echo "the installer's ${path} could not be read: ${state}" >&2
            exit 1
            ;;
    esac
}

step /install/admin "administrator step" \
    --data-urlencode "username=${admin_user}" --data-urlencode "email=${admin_mail}" \
    --data-urlencode "password=${admin_pass}" --data-urlencode "password_confirm=${admin_pass}"

step /install/site "site step" \
    --data-urlencode "site_name=${site_name}" --data-urlencode "site_slogan=${site_slogan}" \
    --data-urlencode "site_mail=${admin_mail}"

# Installed means neither step serves its form any more, and neither sends the
# visitor to another installer page.
for path in /install/admin /install/site; do
    state="$(step_state "$path")"
    if [ "$state" != done ]; then
        echo "the site is not installed: ${path} is ${state}" >&2
        exit 1
    fi
done
