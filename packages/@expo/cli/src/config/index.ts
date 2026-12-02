#!/usr/bin/env node
import chalk from 'chalk';

import type { Command } from '../index';
import { assertArgs, getProjectRoot, printHelp } from '../utils/args';
import { logCmdError } from '../utils/errors';
import { getConfigEnvMode, loadEnvFiles } from '../utils/nodeEnv';

export const expoConfig: Command = async (argv) => {
  const args = assertArgs(
    {
      // Types
      '--help': Boolean,
      '--full': Boolean,
      '--json': Boolean,
      '--type': String,
      // Aliases
      '-h': '--help',
      '-t': '--type',
    },
    argv
  );

  if (args['--help']) {
    printHelp(
      `Show the project config`,
      chalk`npx expo config {dim <dir>}`,
      [
        chalk`<dir>                                    Directory of the Expo project. {dim Default: Current working directory}`,
        `--full                                   Include all project config data`,
        `--json                                   Output in JSON format`,
        `-t, --type <public|prebuild|introspect>  Type of config to show`,
        `-h, --help                               Usage info`,
      ].join('\n')
    );
  }

  return (async () => {
    const projectRoot = getProjectRoot(args);
    // Consume the caller's opt-in before loading project env or running app config subprocesses.
    const useIpc = process.env.__EXPO_CONFIG_IPC === '1' && !!process.send;
    delete process.env.__EXPO_CONFIG_IPC;
    loadEnvFiles(projectRoot, {
      mode: getConfigEnvMode(),
      silent: args['--json'],
    });

    // Load the config module after the help prompt so `npx expo config -h` shows as fast as possible.
    const { configAsync } = await import('./configAsync.js');
    return configAsync(projectRoot, {
      useIpc,
      full: args['--full'],
      json: args['--json'],
      type: args['--type'],
    });
  })().catch(logCmdError);
};
