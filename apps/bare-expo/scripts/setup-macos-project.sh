#!/usr/bin/env bash

export PNPM_CONFIG_FROZEN_LOCKFILE=false

remove_dependencies() {
  local packages=("$@")
  local filter=""
  for pkg in "${packages[@]}"; do
    filter+=" | del(.dependencies[\"$pkg\"]?)"
  done

  filter="${filter# | }"

  local tmp_file
  tmp_file=$(mktemp) || return 1

  jq "$filter" package.json > "$tmp_file" && mv "$tmp_file" package.json
}

echo " ☛  Ensuring macOS project is setup..."

echo " Removing macOS incompatible dependencies..."
remove_dependencies "react-native-reanimated" "react-native-svg"

echo " Copying macOS patches..."
cp -r ./scripts/fixtures/macos/patches/* ../../patches/

echo " Registering macOS patches in pnpm-workspace.yaml..."
node -e "
  const fs = require('fs');
  const patchDir = './scripts/fixtures/macos/patches';
  const workspaceFile = '../../pnpm-workspace.yaml';

  const files = fs.readdirSync(patchDir).filter(f => f.endsWith('.patch'));
  let yaml = fs.readFileSync(workspaceFile, 'utf8');

  // 'react-native-screens@4.26.0' -> 'react-native-screens', '@scope/pkg@1.2.3' -> '@scope/pkg'
  const packageNameOf = (key) => {
    const unquoted = key.trim().replace(/^['\"]|['\"]\$/g, '');
    const versionAt = unquoted.lastIndexOf('@');
    return versionAt > 0 ? unquoted.slice(0, versionAt) : unquoted;
  };

  for (const file of files) {
    if (yaml.includes('patches/' + file)) continue;

    const name = file.replace('.patch', '');
    const parts = name.split('+');
    let pkg;
    if (parts[0].startsWith('@')) {
      pkg = parts[0] + '/' + parts[1];
    } else {
      pkg = parts[0];
    }

    const quotedKey = pkg.includes('/') || pkg.includes('@') ? \"'\" + pkg + \"'\" : pkg;
    const entry = '  ' + quotedKey + ': patches/' + file;

    // Insert after the last entry in patchedDependencies, or replace an entry that already patches
    // this package. pnpm applies at most one patch per package and fails with ERR_PNPM_UNUSED_PATCH
    // when a second, version-pinned entry for the same package is left behind.
    const lines = yaml.split('\n');
    let insertIdx = -1;
    let replaceIdx = -1;
    let inSection = false;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === 'patchedDependencies:') {
        inSection = true;
        continue;
      }
      if (inSection) {
        if (lines[i].startsWith('  ') && lines[i].trim()) {
          insertIdx = i + 1;
          if (packageNameOf(lines[i].split(':')[0]) === pkg) {
            replaceIdx = i;
          }
        } else if (lines[i].trim() && !lines[i].startsWith('  ')) {
          break;
        }
      }
    }

    if (replaceIdx !== -1) {
      lines.splice(replaceIdx, 1, entry);
      yaml = lines.join('\n');
    } else if (insertIdx !== -1) {
      lines.splice(insertIdx, 0, entry);
      yaml = lines.join('\n');
    }
  }

  fs.writeFileSync(workspaceFile, yaml);
"

RN_MACOS_VERSION=$(jq -r '.dependencies["react-native-macos"]' package.json)
if [[ "$RN_MACOS_VERSION" != "null" ]]; then
    echo " ✅ React Native macOS installed"
else
    RN_MINOR_VERSION=$(jq -r '.dependencies["react-native"] | capture("^(?<major>\\d+)\\.(?<minor>\\d+)") | "\( .major ).\( .minor )"' package.json)
    echo " ⚠️  Attempting to install react-native-macos@$RN_MINOR_VERSION..."
    # These versions are explicitly chosen, so opt out of the workspace minimumReleaseAge
    # policy — it would reject any react-native-macos release younger than 24 hours.
    if ! pnpm add "react-native-macos@$RN_MINOR_VERSION" --silent --ignore-scripts --config.minimum-release-age=0; then
        echo "⚠️  Failed to install react-native-macos@$RN_MINOR_VERSION, falling back to latest version"
        # Manually extract the last react-native-macos version (highest) from npm because we can't rely on the @latest tag
        latest_version=$(npm view react-native-macos versions --json | jq -r '.[-1]')
        if ! pnpm add "react-native-macos@$latest_version" --ignore-scripts --config.minimum-release-age=0; then
            echo " ❌ Could not install react-native-macos@$latest_version; the macOS project cannot be set up without it. See the pnpm error above."
            exit 1
        fi
    fi
fi

EXPECTED_REACT_VERSION=$(jq -r '.peerDependencies.react' node_modules/react-native-macos/package.json | sed -E 's/^[~^]//')
CURRENT_REACT_VERSION=$(jq -r '.dependencies.react' package.json)
if [[ "$EXPECTED_REACT_VERSION" == "null" || -z "$EXPECTED_REACT_VERSION" ]]; then
    echo " ⚠️  Could not determine react peer dependency from react-native-macos, skipping react install"
elif [[ "$CURRENT_REACT_VERSION" == "$EXPECTED_REACT_VERSION" ]]; then
    echo " ✅ react@$CURRENT_REACT_VERSION already matches react-native-macos peer dependency"
else
    echo " ⚠️  Pinning react@$EXPECTED_REACT_VERSION to match the react-native-macos renderer (was $CURRENT_REACT_VERSION)..."
    # Write the exact version instead of `pnpm add`: pnpm treats an existing range that already
    # covers the version (e.g. "^19.1.4") as satisfied and keeps it. The root `pnpm install` below
    # resolves the pin.
    tmp_file=$(mktemp) && jq --arg v "$EXPECTED_REACT_VERSION" '.dependencies.react = $v' package.json > "$tmp_file" && mv "$tmp_file" package.json
fi

echo " Excluding react-native-macos from minimumReleaseAge in pnpm-workspace.yaml..."
# The `pnpm add` calls above skip the policy, but the root install verifies the lockfile against it
# and fails with ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION for releases younger than 24 hours.
node -e "
  const fs = require('fs');
  const workspaceFile = '../../pnpm-workspace.yaml';
  const yaml = fs.readFileSync(workspaceFile, 'utf8');
  if (!yaml.includes('minimumReleaseAgeExclude:')) throw new Error('minimumReleaseAgeExclude not found in ' + workspaceFile);
  const entries = ['react-native-macos', \"'@react-native-macos/*'\"]
    .filter((e) => !yaml.includes('  - ' + e + '\n'))
    .map((e) => '  - ' + e + '\n')
    .join('');
  fs.writeFileSync(workspaceFile, yaml.replace('minimumReleaseAgeExclude:\n', 'minimumReleaseAgeExclude:\n' + entries));
"

echo " Running pnpm from root..."
cd ../../
pnpm install --ignore-scripts
