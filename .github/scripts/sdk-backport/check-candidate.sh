#!/usr/bin/env bash
# Runs inside the container. Only the build diff goes to stdout.
set -euo pipefail
exec 3>&1 1>&2
git config --global --add safe.directory /candidate/.git
git clone -q --depth=1 file:///candidate /tmp/backport
cd /tmp/backport
export CI=true SKIP_SKIA_DOWNLOAD=1
npm install -g bun
if [[ -e yarn.lock ]]; then
  yarn install --frozen-lockfile
else
  npm install -g pnpm@10
  pnpm install --frozen-lockfile
fi
mapfile -t names < <(node -p 'JSON.parse(process.env.PACKAGES).map(p => p.name).join("\n")')
mapfile -t dirs < <(node -p 'JSON.parse(process.env.PACKAGES).map(p => p.dir).join("\n")')
build=()
paths=()
for i in "${!dirs[@]}"; do
  dir=${dirs[i]}
  has_build=$(node -p 'const build = require("./" + process.argv[1] + "/package.json").scripts?.build; typeof build === "string" && build.length > 0' "$dir")
  if [[ "$has_build" == true ]]; then
    build+=("${names[i]}")
    paths+=(":(glob)$dir/**/build/**")
  elif [[ "$(git ls-files -- "$dir")" == */build/* ]]; then
    echo "$dir tracks build/ files but has no build script. Rebuild the package manually."
    exit 1
  fi
done
if (( ${#build[@]} == 0 )); then exit 0; fi
node tools/bin/expotools.js check-packages "${build[@]}" --no-test --no-uniformity-check --no-lint --no-dependency-check | tee /tmp/check.log
grep -qF '🏁 All packages passed.' /tmp/check.log
git add -N -- "${dirs[@]}"
git diff --binary --no-renames --no-textconv --no-ext-diff HEAD -- "${paths[@]}" >&3
