#!/bin/sh
# Checks a running catalogue from the outside, over HTTP, as a browser would reach it.
# Behind the proxy stands the stub in vikunja.Caddyfile instead of a real Vikunja.
#
#   deploy/smoke-test/run.sh <base url> <configuration folder>
#
# The folder is the one mounted into the catalogue's container. It has to be empty at the start:
# the test puts a catalogue-config.json in it while the container runs, and takes it away again.
#
# Run it from the checkout the image was built from, with its whole history and its tags: the version
# git reports there has to be in the app.
set -eu

base=$1
config_file=$2/catalogue-config.json
failures=0

if [ -e "$config_file" ]; then
  echo "$config_file already exists; the smoke test needs an empty folder" >&2
  exit 2
fi
# As the build asks for it (see vite.config.ts); with no version tag this is only the commit's short hash.
version=$(git -C "$(dirname "$0")" describe --tags --long --always --abbrev=7 \
  --match='v[0-9]*.[0-9]*.[0-9]*' --exclude='*[!v0-9.]*' --exclude='?*v*' --exclude='*.*.*.*') || version=
if [ -z "$version" ]; then
  echo "git reports no version here; the smoke test has to run in the checkout the image was built from" >&2
  exit 2
fi
trap 'rm -f "$config_file"' EXIT

# check <what should hold> <expected text> <actual text>: passes if the actual text contains the expected.
check() {
  case $3 in
    *"$2"*) echo "ok    $1" ;;
    *)
      echo "FAIL  $1"
      echo "      expected: $2"
      echo "      got:      $3"
      failures=$((failures + 1))
      ;;
  esac
}
get() { curl -sS --max-time 10 "$@"; }
status() { get -o /dev/null -w '%{http_code}' "$@"; }
headers() { get -o /dev/null -D - "$@" | tr -d '\r'; }

page=$(get "$base/")
check 'the app is served at the root' '<title>Card Catalogue</title>' "$page"
check 'the page is checked for a newer version on every visit' 'Cache-Control: no-cache' "$(headers "$base/")"

script=$(printf '%s' "$page" | sed -n 's/.*src="\(\/assets\/[^"]*\.js\)".*/\1/p')
check 'the page names its script' '/assets/' "$script"
check 'the script is served' '200' "$(status "$base$script")"
check 'the version git reports is in the app' "$version" "$(get "$base$script" | grep -oF "$version" | head -n 1)"
check 'the script is kept by the browser' 'immutable' "$(headers "$base$script")"
check 'the home-screen manifest is served' '200' "$(status "$base/manifest.webmanifest")"
check 'a missing file is a 404, not the page' '404' "$(status "$base/assets/missing.js")"
check 'a missing file is not kept by the browser' 'none' "$(headers "$base/assets/missing.js" | grep -i immutable || echo none)"

check 'a call reaches Vikunja with its method, path, query, token and cookie' \
  'vikunja: PATCH /api/v2/tasks/1?page=2 auth=Bearer abc cookie=vikunja_refresh_token=old' \
  "$(get -X PATCH -H 'Authorization: Bearer abc' -H 'Cookie: vikunja_refresh_token=old' "$base/api/v2/tasks/1?page=2")"
check 'the refresh cookie comes back as Vikunja set it' \
  'Set-Cookie: vikunja_refresh_token=new; Path=/api/v2/user/token/refresh; HttpOnly; SameSite=Lax' \
  "$(headers -X POST "$base/api/v2/user/token/refresh")"
check 'only /api/v2 goes to Vikunja' '404' "$(status "$base/api/v1/info")"

check 'without a configuration there is none' '404' "$(status "$base/catalogue-config.json")"
echo '{"withdrawalCabinets": {"ada": 2}}' > "$config_file"
chmod 644 "$config_file"
check 'a configuration is served without a rebuild or restart' '{"withdrawalCabinets": {"ada": 2}}' "$(get "$base/catalogue-config.json")"

[ "$failures" -eq 0 ] || { echo "$failures failed"; exit 1; }
