#!/usr/bin/env bash
set -euo pipefail
fork=expo-bot/expo
target="sdk-$SDK"
branch=$DRAFT_BRANCH
url=$EXISTING_PR
if [[ -z "$url" ]]; then
  cd "$RUNNER_TEMP/candidate"
  git fetch -q --no-tags origin "refs/heads/$target"
  git merge-base --is-ancestor "$BASE" FETCH_HEAD ||
    { echo "The SDK branch no longer contains the backport base. Rerun the backport."; exit 1; }
  tip=$(git rev-parse HEAD)
  [[ $(git rev-parse HEAD^) == "$BASE" ]]
  checks="See the checks on this draft PR."
  if [[ "$REBUILD" == failure ]]; then
    checks+=" The package rebuild failed. Rebuild the tracked build/ output before merging."
  fi
  git_auth=(git -c core.hooksPath=/dev/null -c credential.helper= -c 'credential.helper=!gh auth git-credential')
  remote="https://github.com/$fork.git"
  ref="refs/heads/$branch"
  previous=$("${git_auth[@]}" ls-remote "$remote" "$ref")
  if [[ -n "$previous" ]]; then
    # A prior run may have pushed successfully and then failed to open the PR.
    "${git_auth[@]}" fetch -q "$remote" "$ref"
    if ! git merge-base --is-ancestor FETCH_HEAD^ "$BASE" ||
      ! git log -1 --format=%B FETCH_HEAD | grep -Fxq "(cherry picked from commit $MERGE_SHA)"; then
      echo "The existing fork branch has different ancestry. Its commits have been preserved."
      exit 1
    fi
    if [[ $(git rev-parse 'FETCH_HEAD^{tree}') != "$(git rev-parse "$tip^{tree}")" ]]; then
      checks="A previous run pushed this resolution. Verify its current head in PR CI."
    fi
  else
    "${git_auth[@]}" push --force-with-lease="$ref:" "$remote" "$tip:$ref"
  fi
  format_files() {
    jq -r 'map("<code>" + (. | @html) + "</code>") | join(", ")' <<< "$1"
  }
  resolved=$(format_files "$FILES")
  omitted=$(format_files "${OMITTED_FILES:-[]}")
  if [[ -n "$omitted" ]]; then
    checks="**Review required.** The bot omitted changes to $omitted because these paths are absent from the SDK. Check whether the changes belong elsewhere before merging. $checks"
  fi
  cat > "$RUNNER_TEMP/body.md" <<BODY
## Why

Backport #$PR_NUMBER to \`$target\`. The cherry-pick of $MERGE_SHA had conflicts.

## How

Reapplied the change in $resolved to the SDK version. Review the conflict resolutions and any SDK-specific edits to newly added lines.

(cherry picked from commit $MERGE_SHA)

## Test Plan

$checks [Workflow run]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID)

## Screenshots

See the original pull request for any visible changes.

## Checklist

- [ ] Verify the backport on the target SDK. Keep the cherry-pick trailer in the merge commit for stacked backports.
BODY
  url=$(gh pr create --repo "$GITHUB_REPOSITORY" --draft --base "$target" --head "expo-bot:$branch" \
    --title "[sdk-$SDK] Backport #$PR_NUMBER" --body-file "$RUNNER_TEMP/body.md")
fi
message="Backport for \`$target\`: $url"
backport_to_review=$(gh pr view "$url" --repo "$GITHUB_REPOSITORY" --json number,state,reviewRequests,latestReviews |
  jq -r --arg author "$PR_AUTHOR" '
    select(.state == "OPEN")
    | select([.reviewRequests[].login, .latestReviews[].author.login]
             | map(strings | ascii_downcase) | index($author | ascii_downcase) == null)
    | .number')
if [[ -n "$backport_to_review" ]] &&
  ! gh api "repos/$GITHUB_REPOSITORY/pulls/$backport_to_review/requested_reviewers" --silent -f "reviewers[]=$PR_AUTHOR"; then
  message+=" GitHub could not request a review from @$PR_AUTHOR. Please review the draft or choose another reviewer."
fi
gh pr comment "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --body "$message"
