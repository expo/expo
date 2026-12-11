#!/usr/bin/env bash
# Runs inside the container. Only the build diff goes to stdout.
set -euo pipefail
exec 3>&1 1>&2
git -c safe.directory=/candidate -c safe.directory=/candidate/.git clone -q --depth=1 file:///candidate /tmp/backport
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
node tools/bin/expotools.js check-packages "${names[@]}" --no-uniformity-check --no-lint --no-dependency-check | tee /tmp/check.log
grep -qF '🏁 All packages passed.' /tmp/check.log
mapfile -t dirs < <(node -p 'JSON.parse(process.env.PACKAGES).map(p => p.dir).join("\n")')
paths=()
for dir in "${dirs[@]}"; do
  if [[ "$(git ls-files -- "$dir")" == */build/* ]]; then
    node -e 'if (!require("./" + process.argv[1] + "/package.json").scripts?.build) process.exit(1)' "$dir"
  fi
  paths+=(":(glob)$dir/**/build/**")
done
git add -N -- "${dirs[@]}"
git diff --binary --no-renames --no-textconv --no-ext-diff HEAD -- "${paths[@]}" >&3
