#!/usr/bin/env bash

set -xeuo pipefail

ROOT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )"/../../.. && pwd )"
export PATH="$ROOT_DIR/bin:$PATH"

if [ -n "${EXPO_TOKEN+x}" ]; then
  echo "Unsetting EXPO_TOKEN"
  unset EXPO_TOKEN
else
  echo "EXPO_TOKEN is not set"
fi

if [ "$EAS_BUILD_PLATFORM" = "android" ]; then
  sudo apt-get -y update
  sudo apt-get -y install ruby icu-devtools libicu-dev maven
  sdkmanager "cmdline-tools;latest"
  sdkmanager "cmake;3.30.5"
elif [ "$EAS_BUILD_PLATFORM" = "ios" ]; then
  df -h /
  du -sh "$HOME/Library/Developer/CoreSimulator/Devices" || true
  xcrun simctl shutdown all || true
  xcrun simctl delete all || true
  df -h /
fi

if [ "$EAS_BUILD_PROFILE" = "release-client" ] || [ "$EAS_BUILD_PROFILE" = "publish-client" ]; then
  cp "$DECRYPTED_KEYS" "$ROOT_DIR/secrets/keys.json"
fi

# Only Expo Go for Android builds from the react-native submodule.
if [ "$EAS_BUILD_PLATFORM" = "android" ]; then
  cat << EOF > $ROOT_DIR/.gitmodules
[submodule "react-native-lab/react-native"]
  path = react-native-lab/react-native
  url = https://github.com/expo/react-native.git
  branch = exp-latest
  update = checkout
EOF

  git submodule update --init

  # The react-native submodule uses yarn internally.
  yarn --cwd $ROOT_DIR/react-native-lab/react-native install --frozen-lockfile

  # Build the codegen CLI. Its output is no longer committed to the submodule, and yarn does not run
  # the package's own prepare script for a workspace package, so nothing else creates it. Every
  # module's generateCodegenSchemaFromJavaScript task reads react-native-codegen/lib directly.
  yarn --cwd $ROOT_DIR/react-native-lab/react-native/packages/react-native-codegen build
fi

if [ -n "${EAS_BUILD_NPM_CACHE_URL-}" ]; then
  sed -i -e "s#https://registry.yarnpkg.com#$EAS_BUILD_NPM_CACHE_URL#g" $ROOT_DIR/yarn.lock || true
fi

pushd $ROOT_DIR/tools

# Install just the `tools` workspace and its deps so `et` can run here. The
# root `pnpm install` runs in a later EAS phase.
pnpm install --filter expotools... --ignore-scripts --dir "$ROOT_DIR"
TURBO_TEAM=expo pnpm --dir "$ROOT_DIR" exec turbo build --filter expotools...

if [ "$EAS_BUILD_PROFILE" = "release-client" ] && [ "$EAS_BUILD_PLATFORM" = "ios" ]; then
  et eas remove-background-permissions-from-info-plist
fi
