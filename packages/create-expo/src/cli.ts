#!/usr/bin/env node
import type { Spec } from 'arg';
import chalk from 'chalk';

import { ExitError } from './error';
import { Log } from './log';
import { formatSelfCommand } from './resolvePackageManager';
import { assertWithOptionsArgs, printHelp, resolveStringOrBooleanArgsAsync } from './utils/args';
import { PACKAGE_NAME } from './utils/update-check';

const debug = require('debug')('expo:init:cli') as typeof console.log;

const getPackageJson = () => {
  try {
    return require('create-expo/package.json');
  } catch {
    return null;
  }
};

async function run() {
  const argv = process.argv.slice(2) ?? [];
  const rawArgsMap: Spec = {
    // Types
    '--yes': Boolean,
    '--no-install': Boolean,
    '--no-agents-md': Boolean,
    '--cocoapods': Boolean,
    // Hidden from the help; accepted so that existing scripts keep working.
    '--swiftpm': Boolean,
    '--help': Boolean,
    '--version': Boolean,
    // Aliases
    '-y': '--yes',
    '-h': '--help',
    '-v': '--version',
  };
  const args = assertWithOptionsArgs(rawArgsMap, {
    argv,
    permissive: true,
  });

  if (args['--swiftpm']) {
    console.warn(
      chalk.yellow(
        `--swiftpm has no effect: Swift Package Manager is the default for new projects on iOS. To use CocoaPods, pass --cocoapods or set "ios": { "useCocoaPods": true } in the app config.`
      )
    );
  }

  if (args['--version']) {
    Log.exit(getPackageJson()?.version ?? '0.0.0', 0);
  }

  if (args['--help']) {
    const nameWithoutCreate = PACKAGE_NAME.replace('create-', '');
    printHelp(
      `Creates a new Expo project`,
      chalk`npx ${PACKAGE_NAME} {cyan <path>} [options]`,
      [
        `-y, --yes             Use the default options for creating a project`,
        `    --no-install      Skip installing npm packages, CocoaPods, or Swift packages`,
        `    --no-agents-md    Skip generating AGENTS.md and .claude/settings.json`,
        `    --cocoapods       iOS: use CocoaPods instead of Swift Package Manager`,
        chalk`-t, --template {gray [pkg]}  NPM template to use: default, blank, blank-typescript, tabs, bare-minimum. Default: default`,
        chalk`-e, --example {gray [name]}  Example name from {underline https://github.com/expo/examples}.`,
        `-v, --version         Version number`,
        `-h, --help            Usage info`,
      ].join('\n'),
      chalk`
    {gray To choose a template pass in the {bold --template} arg:}

    {gray $} ${formatSelfCommand()} {cyan --template}

    {gray To choose an Expo example pass in the {bold --example} arg:}

    {gray $} ${formatSelfCommand()} {cyan --example}
    {gray $} ${formatSelfCommand()} {cyan --example with-router}

    {gray The package manager used for installing}
    {gray node modules is based on how you invoke the CLI:}

    {bold  npm:} {cyan npx ${PACKAGE_NAME}}
    {bold yarn:} {cyan yarn create ${nameWithoutCreate}}
    {bold pnpm:} {cyan pnpm create ${nameWithoutCreate}}
    {bold  bun:} {cyan bun create ${nameWithoutCreate}}
    `
    );
  }

  const { AnalyticsEventPhases, AnalyticsEventTypes, flushAsync, track } =
    await import('./telemetry');
  try {
    const parsed = await resolveStringOrBooleanArgsAsync(argv, rawArgsMap, {
      '--template': Boolean,
      '--example': Boolean,
      '-t': '--template',
      '-e': '--example',
    });

    debug(`Default args:\n%O`, args);
    debug(`Parsed:\n%O`, parsed);

    const { createAsync } = await import('./createAsync');
    await createAsync(parsed.projectRoot, {
      yes: !!args['--yes'],
      template: parsed.args['--template'],
      example: parsed.args['--example'],
      install: !args['--no-install'],
      agentsMd: !args['--no-agents-md'],
      cocoapods: !!args['--cocoapods'],
    });

    // Track successful event.
    track({
      event: AnalyticsEventTypes.CREATE_EXPO_APP,
      properties: { phase: AnalyticsEventPhases.SUCCESS },
    });

    // Flush all events.
    await flushAsync();
  } catch (error: any) {
    // ExitError has already been logged, all others should be logged before exiting.
    if (!(error instanceof ExitError)) {
      Log.exception(error);
    }

    // Track the failure.
    track({
      event: AnalyticsEventTypes.CREATE_EXPO_APP,
      properties: { phase: AnalyticsEventPhases.FAIL, message: error.cause },
    });

    // Flush all telemetry events.
    await flushAsync().finally(() => {
      // Exit with the error code or non-zero.
      // Ensure we exit even if the telemetry fails.
      process.exit(error.code || 1);
    });
  } finally {
    const shouldUpdate = await (await import('./utils/update-check')).default;
    await shouldUpdate();
  }
}

run();
