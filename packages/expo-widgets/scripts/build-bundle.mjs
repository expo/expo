#!/usr/bin/env node

// Build the ExpoWidgets.bundle.
// Use `yarn build:bundle` to run this script.

import spawn from '@expo/spawn-async';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';

// NOTE: Modified from expo-constants/expo-updates entrypoint. We cd into the right folder anyway
const [, , possibleProjectRoot = process.cwd(), platform = 'ios', bundleOutput] = argv;

// TODO: Verify we can remove projectRoot validation, now that we no longer
// support React Native <= 62
let projectRoot;
if (fs.existsSync(path.join(possibleProjectRoot, 'package.json'))) {
  projectRoot = possibleProjectRoot;
} else if (fs.existsSync(path.join(possibleProjectRoot, '..', 'package.json'))) {
  projectRoot = path.resolve(possibleProjectRoot, '..');
} else {
  throw new Error(
    `Unable to locate project (no package.json found) at path: ${possibleProjectRoot}`
  );
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(__dirname);

// NODE_BINARY is set for Xcode builds via the `with-node.sh` script.
const nodePath = process.env.NODE_BINARY || 'node';
const outputDir = path.join(__dirname, '../bundle/build');
const defaultBundleOutput = path.join(outputDir, 'ExpoWidgets.bundle');
const appBundlePath = path.resolve(projectRoot, bundleOutput ?? defaultBundleOutput);

await fs.promises.rm(appBundlePath, { recursive: true, force: true });
await fs.promises.mkdir(path.dirname(appBundlePath), { recursive: true });

function exportBundle(outputPath, extraArguments = []) {
  return spawn(
    nodePath,
    [
      require.resolve('expo/bin/cli'),
      'export:embed',
      '--platform',
      platform,
      '--bundle-output',
      outputPath,
      '--entry-file',
      path.join(__dirname, '../bundle/index.ts'),
      '--dev',
      'false',
      '--skip-server',
      ...extraArguments,
    ],
    {
      stdio: 'inherit',
      cwd: projectRoot,
      env: {
        ...process.env,
        EXPO_OVERRIDE_METRO_CONFIG: path.join(__dirname, '../metro.config.js'),
      },
    }
  );
}

const result = await exportBundle(appBundlePath);

if (result.error) {
  process.exit(1);
}

if (platform === 'ios') {
  const bytecodePath = path.join(path.dirname(appBundlePath), 'ExpoWidgets.hbc');
  await fs.promises.rm(bytecodePath, { force: true });
  try {
    await exportBundle(bytecodePath, ['--bytecode']);
  } catch (error) {
    console.warn(
      `expo-widgets: The widget runtime bundle could not be compiled to Hermes bytecode (${error.message}). The build continues without ExpoWidgets.hbc. See the output of expo export:embed above for the cause.`
    );
  }
}
