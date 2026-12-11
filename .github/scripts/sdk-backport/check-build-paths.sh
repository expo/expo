#!/usr/bin/env bash
set -euo pipefail
staged=$(mktemp)
trap 'rm -f "$staged"' EXIT
if ! jq -e 'all(test("\\s") | not)' <<< "${DIRS:?Expected package directories}" > /dev/null; then
  echo 'A package directory contains whitespace. Check the package paths before applying the build patch.'
  exit 1
fi
mapfile -t dirs < <(jq -r '.[]' <<< "$DIRS")
git -C "$1" diff --cached --raw -z --no-renames --ignore-submodules=none > "$staged"
regular='^(000000|100644|100755)$'
while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
  read -r old new _ <<< "${meta#:}"
  in_build=false
  for dir in "${dirs[@]}"; do
    [[ "$path" == "$dir"/* && "/${path#"$dir"/}" == */build/* ]] && in_build=true
  done
  if ! $in_build || [[ "/${path,,}" == */.git* ]] \
    || ! [[ "$old" =~ $regular && "$new" =~ $regular ]] \
    || [[ "$old" != 000000 && "$new" != 000000 && "$old" != "$new" ]]; then
    echo "::error::The patch changes $path from mode $old to $new. It may change only regular files in build/ folders of $DIRS."
    exit 1
  fi
done < "$staged"
