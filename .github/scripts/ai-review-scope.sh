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
#                               that name only packages in the scope, and none holds
#                               review rules (see changes_review_rules).
#                               With HEAD_SHA, the PR's head is still that commit.
#                               With WHOLE_PR, the base is the default branch at a commit
#                               that holds the scope's prompts.
# It does not fail: if it cannot read the scope or the files, it writes false.
set -euo pipefail

ROUTING=.expo-agents/code-review/routing.jsonc

# Only full-line `//` comments are stripped, so keep the file free of trailing ones.
mapfile -t globs < <(sed 's#^[[:space:]]*//.*##' "$ROUTING" |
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

# These files are the rules that decide a PR: a package's REVIEW.md, the workflows,
# the review prompts, the ecr launcher and the npm config that it installs with,
# and the guides that reviewers read.
# A PR must not change the rules that decide it.
changes_review_rules() {
  [[ ${1##*/} == REVIEW.md || $1 == .github/* || $1 == .expo-agents/* || $1 == scripts/expo-code-review ||
    $1 == .npmrc || $1 == CONTRIBUTING.md || $1 == guides/* ]]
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
  changes_review_rules packages/patch-project/REVIEW.md
  changes_review_rules packages/patch-project/PREVIEW.md && exit 1
  changes_review_rules .github/workflows/ci.yml
  changes_review_rules packages/expo/.github/notes.md && exit 1
  changes_review_rules CONTRIBUTING.md
  changes_review_rules packages/expo/CONTRIBUTING.md && exit 1
  WHOLE_PR=true in_scope packages/expo/src/index.ts
  echo "ai-review-scope self-test ok"
  exit 0
fi

if [ "${#globs[@]}" -eq 0 ]; then
  echo "::warning::Could not read the autonomous scope paths from $ROUTING."
fi
# Each line is `<kind><TAB><path>[<TAB><packages>]`. A rename also lists its old path,
# as kind `old`. A changeset lists the package names its front matter bumps.
# A name with a line break would read as two files, so it fails the whole list.
# A failed page clears the list instead of keeping the pages before it.
files=$(gh api --paginate "repos/$REPO/pulls/$PR/files" --jq '.[] |
  if ([.filename, .previous_filename // ""] | any(test("[\\n\\r\\t]")))
  then error("control character in a file name") else . end |
  if (.filename | test("^\\.changeset/[^/]+\\.md$")) and .status == "added"
  then "changeset\t\(.filename)\t\([(.patch // "") | scan("(?m)^\\+[\"'\'']?([@A-Za-z0-9._/-]+)[\"'\'']?: *(?:patch|minor|major) *$")[0]] | join(","))"
  else "file\t\(.filename)", (.previous_filename // empty | "old\t\(.)") end') ||
  files=""
# The files API stops at 3000 files, so a longer PR cannot be all in the scope.
# This call comes after the list, so a push while the list was read shows as another head.
pr=$(gh api "repos/$REPO/pulls/$PR" \
  --jq '[.changed_files, .head.sha, .base.ref, .base.sha, .base.repo.default_branch] | @tsv') || pr=""
IFS=$'\t' read -r changed head base_ref base_sha default_branch <<< "$pr"
listed=$(grep -c $'^\\(file\\|changeset\\)\t' <<< "$files" || true)
autonomous=false
only_autonomous=false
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
    if changes_review_rules "$file"; then
      echo "::notice::The PR changes review rules (a REVIEW.md, .github, .expo-agents, scripts/expo-code-review, .npmrc, CONTRIBUTING.md or guides), so expo-bot does not approve it or request changes. A maintainer must review the PR."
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
