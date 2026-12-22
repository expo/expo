#!/usr/bin/env bash

# Generates the Swift packages that the Expo Go Xcode project links. Git ignores them.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

../../bin/et prebuild expo-modules-jsi
node node_modules/react-native/scripts/setup-apple-spm.js update --yes
