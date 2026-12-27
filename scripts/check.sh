#!/bin/sh
# Runs the tests, the lint and the build (which includes the typecheck) side by side. Prints one line for each, and the
# whole output of what failed.
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d "${TMPDIR:-/tmp}/card-catalogue.XXXXXX")
trap 'rm -rf "$out"' EXIT
for name in test lint build; do
  (code=0; npm run --silent "$name" >"$out/$name" 2>&1 || code=$?; echo $code >"$out/$name.code") &
done
wait
failed=0
for name in test lint build; do
  if [ "$(cat "$out/$name.code")" = 0 ]; then
    echo "ok: $name $(grep -E '^ +Tests ' "$out/$name" | tr -s ' ')"
  else
    failed=1
    echo "FAILED: $name"
    cat "$out/$name"
  fi
done
exit $failed
