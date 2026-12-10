#!/usr/bin/env bash
# Find whether a PR changes files in the autonomous review scope.
#
# routing.jsonc is the one list of autonomous review paths. Run this from a checkout
# of the default branch, so a PR cannot change the list it is checked against.
# ecr reads routing.jsonc from the PR's base commit, so a PR into another branch can
# get a different answer from ecr. ecr still gates the sandbox on its own.
#
# Env: GH_TOKEN, REPO, PR. WHOLE_PR=true puts every changed file in the scope: a
# maintainer asked for the autonomous review of this PR with `/review autonomous`.
# HEAD_SHA, when set, is the commit that the review is for.
# Writes to $GITHUB_OUTPUT:
#   autonomous=true|false       some changed file is in the scope
#   only_autonomous=true|false  every changed file is in the scope, apart from changesets
#                               that name only packages in the scope, and none needs
#                               a human review (see needs_human_review).
#                               With HEAD_SHA, the PR's head is still that commit.
#                               With WHOLE_PR, the base is the default branch at a commit
#                               that holds the scope's prompts.
# It does not fail: if it cannot read the scope or the files, it writes false.
set -euo pipefail

ROUTING=.expo-agents/code-review/routing.jsonc

# Only full-line `//` comments are stripped, so keep the file free of trailing ones.
# The self-test must pass with the bash 3.2 of macOS, so no `mapfile` and no `${var,,}`.
globs=()
while IFS= read -r glob; do
  globs+=("$glob")
done < <(sed 's#^[[:space:]]*//.*##' "$ROUTING" |
  jq -r '.scopes[] | select(.name == "autonomous") | .paths[]')

# Bash globs do not match like ecr's, so accept only `<dir>/**` and match its prefix.
for glob in "${globs[@]}"; do
  prefix=${glob%/\*\*}
  if [ "$prefix" = "$glob" ] || [[ $prefix == *[\*?[]* ]]; then
    echo "::warning::Unsupported autonomous scope path '$glob' in $ROUTING. Use '<dir>/**'."
    globs=()
    break
  fi
done

in_scope() {
  [ "${WHOLE_PR:-}" != true ] || return 0
  local glob
  for glob in "${globs[@]}"; do
    if [[ $1 == "${glob%\*\*}"* ]]; then
      return 0
    fi
  done
  return 1
}

# A PR must not change the rules that decide it: a package's REVIEW.md, the workflows,
# the review prompts and the guides that reviewers read.
# The other paths run in CI, at install time or in a git hook.
# Keep them equal to rule 6 of .expo-agents/verify/prompt.md.
# Only the file name is known here, so each package.json counts.
needs_human_review() {
  local path
  # A path that `tr` cannot read needs a human review.
  path=$(tr '[:upper:]' '[:lower:]' <<< "$1") || return 0
  case $path in
    .github/* | .expo-agents/* | .expo-code-review/* | guides/* | contributing.md | \
      bin/* | tools/* | scripts/* | .changeset/config.json) return 0 ;;
  esac
  case /$path in
    */.eas/* | */fastlane/* | */patches/* | */.husky/* | */secrets/* | \
      */.claude/* | */.agents/* | */.cursor/*) return 0 ;;
  esac
  case ${path##*/} in
    review.md | agents.md | claude.md | gemini.md | .mcp.json | package.json | turbo.json | \
      *.lock | *.lockb | *.lockfile | *-lock.yaml | *-lock.json | npm-shrinkwrap.json | package.resolved | \
      binding.gyp | .pnpmfile.* | pnpm-workspace.yaml | .npmrc | .yarnrc* | bunfig.toml | gemfile | podfile | \
      .gitmodules | .gitattributes | .lintstagedrc* | lint-staged.config.* | lefthook* | .lefthook* | \
      .env* | *.pem | *.key | *.p8 | *.p12 | *.pfx | *.jks | *.keystore | *.cer | *.crt | *.mobileprovision)
      return 0
      ;;
  esac
  return 1
}

# ecr reads the scope's prompts from <config>/.expo-agents/code-review/ in the PR's base commit.
base_has_scope_prompts() {
  local config
  config=$(sed 's#^[[:space:]]*//.*##' "$ROUTING" |
    jq -r '.scopes[] | select(.name == "autonomous") | .config // empty') || return 1
  [ -n "$config" ] &&
    gh api "repos/$REPO/contents/$config/.expo-agents/code-review/config.jsonc?ref=$base_sha" --silent 2> /dev/null
}

if [ "${1:-}" = --self-test ]; then
  in_scope packages/patch-project/src/index.ts
  in_scope packages/expo/src/index.ts && exit 1
  in_scope packages/patch-project-extra/index.ts && exit 1
  in_scope packages/patch-project && exit 1
  needs_human_review packages/patch-project/REVIEW.md
  needs_human_review packages/patch-project/PREVIEW.md && exit 1
  needs_human_review .github/workflows/ci.yml
  needs_human_review packages/expo/.github/notes.md && exit 1
  needs_human_review CONTRIBUTING.md
  needs_human_review packages/expo/CONTRIBUTING.md && exit 1
  needs_human_review tools/src/Publish.ts
  needs_human_review apps/bare-expo/scripts/start.sh && exit 1
  needs_human_review apps/eas-expo-go/.eas/workflows/build.yml
  needs_human_review apps/bare-expo/ios/Podfile.lock
  needs_human_review packages/expo/package.json
  needs_human_review packages/expo-screen-orientation/src/OrientationLock.ts && exit 1
  WHOLE_PR=true in_scope packages/expo/src/index.ts
  echo "ai-review-scope self-test ok"
  exit 0
fi

if [ "${#globs[@]}" -eq 0 ]; then
  echo "::warning::Could not read the autonomous scope paths from $ROUTING."
fi
# Each line is `<kind><TAB><path>[<TAB><packages>]`. A rename also lists its old path,
# as kind `old`. A changeset lists the package names its front matter bumps.
# A submodule pointer has kind `submodule`.
# A name with a line break would read as two files, so it fails the whole list.
# A failed page clears the list instead of keeping the pages before it.
files=$(gh api --paginate "repos/$REPO/pulls/$PR/files" --jq '.[] |
  if ([.filename, .previous_filename // ""] | any(test("[\\n\\r\\t]")))
  then error("control character in a file name") else . end |
  if (.filename | test("^\\.changeset/[^/]+\\.md$")) and .status == "added"
  then "changeset\t\(.filename)\t\([(.patch // "") | scan("(?m)^\\+[\"'\'']?([@A-Za-z0-9._/-]+)[\"'\'']?: *(?:patch|minor|major) *$")[0]] | join(","))"
  elif ((.patch // "") | test("(?m)^[-+]Subproject commit [0-9a-f]+$"))
  then "submodule\t\(.filename)"
  else "file\t\(.filename)", (.previous_filename // empty | "old\t\(.)") end') ||
  files=""
# The files API stops at 3000 files, so a longer PR cannot be all in the scope.
# This call comes after the list, so a push while the list was read shows as another head.
pr=$(gh api "repos/$REPO/pulls/$PR" \
  --jq '[.changed_files, .head.sha, .base.ref, .base.sha, .base.repo.default_branch] | @tsv') || pr=""
IFS=$'\t' read -r changed head base_ref base_sha default_branch <<< "$pr"
listed=$(grep -c $'^\\(file\\|changeset\\|submodule\\)\t' <<< "$files" || true)
autonomous=false
only_autonomous=false
needs_human=""
if [ -n "$files" ] && [ "${#globs[@]}" -gt 0 ] && [ "$changed" = "$listed" ] &&
  [ "${HEAD_SHA:-$head}" = "$head" ]; then
  only_autonomous=true
fi
while IFS=$'\t' read -r kind file packages; do
  [ -n "$file" ] || continue
  if [ "$kind" = changeset ] && [ "${WHOLE_PR:-}" != true ]; then
    # npm names map to directories here: `patch-project` is packages/patch-project.
    [ -n "$packages" ] || only_autonomous=false
    for package in ${packages//,/ }; do
      in_scope "packages/$package/" || only_autonomous=false
    done
  elif in_scope "$file"; then
    [ "$kind" = old ] || autonomous=true
    if [ "$kind" = submodule ] || needs_human_review "$file"; then
      [ -n "$needs_human" ] ||
        echo "::notice::expo-bot does not approve the PR or request changes, because the PR changes $file. A maintainer must review a change to that path (see needs_human_review in .github/scripts/ai-review-scope.sh)."
      needs_human=$file
      only_autonomous=false
    fi
  else
    only_autonomous=false
  fi
done <<< "$files"
[ "$autonomous" = true ] || only_autonomous=false
# With WHOLE_PR, ecr takes the routing from this checkout and the scope's prompts from the
# PR's base commit.
# Another base branch can hold changed prompts, and ecr reviews with the root prompts
# when the base commit has none.
if [ "${WHOLE_PR:-}" = true ] && [ "$only_autonomous" = true ]; then
  if [ "$base_ref" != "$default_branch" ]; then
    echo "::notice::The PR's base branch is not $default_branch, so expo-bot does not approve the PR or request changes. Comment /review autonomous again when the PR targets $default_branch."
    only_autonomous=false
  elif ! base_has_scope_prompts; then
    echo "::notice::The PR's base commit has no autonomous review prompts, or they could not be read. ecr reviews with the root prompts, so expo-bot does not approve the PR or request changes. A maintainer must review the PR."
    only_autonomous=false
  fi
fi
echo "autonomous=$autonomous" >> "$GITHUB_OUTPUT"
echo "only_autonomous=$only_autonomous" >> "$GITHUB_OUTPUT"
