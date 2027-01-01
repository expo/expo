import assert from 'node:assert/strict';
import test from 'node:test';

import { getPrebuildModes } from './publishPrebuilds.js';

const SKIP = { EXPO_PUBLISH_SKIP_PREBUILDS: '1' };

test('a release that skips prebuilds still requires the iOS prebuilds of a listed package', () => {
  const env = { ...SKIP, EXPO_PUBLISH_IOS_PREBUILD_PACKAGES: 'expo-modules-core,expo-dev-menu' };
  assert.deepEqual(getPrebuildModes(env, 'expo-dev-menu'), { ios: 'required', android: 'skip' });
});

test('the iOS package list ignores whitespace and empty entries', () => {
  const env = {
    ...SKIP,
    EXPO_PUBLISH_IOS_PREBUILD_PACKAGES: ' expo-modules-core , ,expo-dev-menu,',
  };
  assert.equal(getPrebuildModes(env, 'expo-modules-core').ios, 'required');
  assert.equal(getPrebuildModes(env, 'expo-dev-menu').ios, 'required');
  assert.equal(getPrebuildModes(env, '').ios, 'skip');
});
