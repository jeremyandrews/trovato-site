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
# is intended.
# shellcheck disable=SC2086
c() { curl -sS ${INSTALL_CURL_OPTS:-} -c "$jar" -b "$jar" "$@"; }

# The value of the hidden input NAME in the form saved in $page.
hidden() {
    sed -n "s/.*name=\"$1\" value=\"\([^\"]*\)\".*/\1/p" "$page" | head -n 1
}

# GET the form at PATH into $page. Prints its status.
form() { c -o "$page" -w '%{http_code}' "${base}$1"; }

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
        --data-urlencode "_token=${token}" --data-urlencode "_form_build_id=${build}" "$@")"
    case "$code" in
        301 | 302 | 303 | 307 | 308) ;;
        *)
            echo "the installer refused ${path}: it answered ${code}" >&2
            exit 1
            ;;
    esac
}

if [ "$(form /install/admin)" = 200 ]; then
    submit /install/admin \
        --data-urlencode "username=${admin_user}" --data-urlencode "email=${admin_mail}" \
        --data-urlencode "password=${admin_pass}" --data-urlencode "password_confirm=${admin_pass}"
    echo "    administrator created (${admin_user})"
else
    echo "    (administrator step already done)"
fi

if [ "$(form /install/site)" = 200 ]; then
    submit /install/site \
        --data-urlencode "site_name=${site_name}" --data-urlencode "site_slogan=${site_slogan}" \
        --data-urlencode "site_mail=${admin_mail}"
    echo "    site step done (${site_name})"
else
    echo "    (site step already done)"
fi

# Installed means the installer no longer serves its first form.
code="$(form /install/admin)"
case "$code" in
    301 | 302 | 303 | 307 | 308) ;;
    *)
        echo "the site is not installed: /install/admin answered ${code}" >&2
        exit 1
        ;;
esac
