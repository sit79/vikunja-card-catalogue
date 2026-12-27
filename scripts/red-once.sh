#!/bin/bash
# Shows that a test guards a rule: breaks the rule in a scratch copy and runs the test there. The checkout stays as it is.
#
#   scripts/red-once.sh <file> <sed expression> <test file>
#   scripts/red-once.sh src/ui/useSunlight.ts 's/&& reading/\&\& false/' src/sunlight.test.tsx
#
# If many tests go red, the expression probably broke more than the one rule.
#
# Instead of a test file, `look` runs `npm run look` in the phone layout (outside a sandbox; not while another one runs).
# Exit code: 0 the test went red, as it should; 1 it stayed green and guards nothing; 2 the trial itself went wrong.
set -eu
[ $# = 3 ] || { sed -n '2,10s/^# \{0,1\}//p' "$0"; exit 2; }
file=$1 expression=$2 test=$3
cd "$(dirname "$0")/.."
root=$PWD
copy=$(mktemp -d "${TMPDIR:-/tmp}/card-catalogue.XXXXXX")
trap 'rm -rf "$copy"' EXIT
git ls-files -co --exclude-standard -z | while IFS= read -r -d '' f; do [ ! -f "$f" ] || printf '%s\0' "$f"; done | tar -cf - --null -T - | tar -xf - -C "$copy"
ln -s "$root/node_modules" "$copy/node_modules"
sed "$expression" "$file" >"$copy/$file"
if cmp -s "$file" "$copy/$file"; then echo "Nothing changed in $file: the expression doesn't match."; exit 2; fi
diff "$file" "$copy/$file" || true
cd "$copy"
if [ "$test" = look ]; then
  code=0; LAYOUT=phone node scripts/look.mjs >out 2>&1 || code=$?
  red='not so:'
else
  code=0; npx vitest run "$test" >out 2>&1 || code=$?
  red='×'
fi
if [ $code = 0 ]; then echo "STAYED GREEN: $test doesn't notice."; exit 1; fi
if ! grep -q "$red" out; then echo "Broken altogether, which says nothing about the rule:"; tail -30 out; exit 2; fi
echo "Red, as it should be:"
grep "$red" out
