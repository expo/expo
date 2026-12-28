// @ts-nocheck
/**
 * Runs after the test framework is installed, so it can add hooks. Jest runs it after `setup.js`.
 */
'use strict';

const { beforeEach } = require('@jest/globals');

const { restoreDefaultImplementations } = require('./nativePackages');

// Jest's `resetMocks` option removes the implementations of all mock functions before each test. This hook
// runs after that and before the hooks of the test file, and gives the package mocks their defaults back.
beforeEach(() => {
  restoreDefaultImplementations();
});
