#!/usr/bin/env node
import { installEventLogger } from '2g';
import { boolish } from '@expo/env';
import arg from 'arg';
import chalk from 'chalk';

import { markAsParentCommand } from './utils/parentCommand';
import { reportProgramStartup } from './utils/programStatus';

// Bridge the legacy `EXPO_DEBUG`/`DEBUG=expo:*` switches onto `2g`'s `LOG_DEBUG` so existing
// muscle memory keeps surfacing debug events. This must run before `installEventLogger()` so the
// debug flag is honored when the session activates.
if (boolish('EXPO_DEBUG', false) || /(^|[,\s])expo(:|\*|$)/.test(process.env.DEBUG ?? '')) {
  process.env.EXPO_DEBUG = '1';
  process.env.LOG_DEBUG ??= '*';
}

const defaultCmd = 'start';

export type Command = (argv?: string[]) => void;

const commands: { [command: string]: () => Promise<Command> } = {
  // Add a new command here
  // Project commands must select a mode before loading app config or env files.
  run: () => import('../src/run/index.js').then((i) => i.expoRun),
  'run:ios': () => import('../src/run/ios/index.js').then((i) => i.expoRunIos),
  'run:android': () => import('../src/run/android/index.js').then((i) => i.expoRunAndroid),
  compile: () => import('../src/compile/index.js').then((i) => i.expoCompile),
  'compile:ios': () => import('../src/compile/ios/index.js').then((i) => i.expoCompileIos),
  'compile:android': () =>
    import('../src/compile/android/index.js').then((i) => i.expoCompileAndroid),
  start: () => import('../src/start/index.js').then((i) => i.expoStart),
  prebuild: () => import('../src/prebuild/index.js').then((i) => i.expoPrebuild),
  config: () => import('../src/config/index.js').then((i) => i.expoConfig),
  export: () => import('../src/export/index.js').then((i) => i.expoExport),
  'export:web': () => import('../src/export/web/index.js').then((i) => i.expoExportWeb),
  'export:embed': () => import('../src/export/embed/index.js').then((i) => i.expoExportEmbed),

  serve: () => import('../src/serve/index.js').then((i) => i.expoServe),

  // Recorded command sessions (primarily for agents).
  command: () => import('../src/command/index.js').then((i) => i.expoCommand),
  'command:ps': () => import('../src/command/ps/index.js').then((i) => i.expoCommandPs),
  'command:events': () => import('../src/command/events/index.js').then((i) => i.expoCommandEvents),

  // Auxiliary commands
  install: () => import('../src/install/index.js').then((i) => i.expoInstall),
  add: () => import('../src/install/index.js').then((i) => i.expoInstall),
  customize: () => import('../src/customize/index.js').then((i) => i.expoCustomize),
  lint: () => import('../src/lint/index.js').then((i) => i.expoLint),

  // Auth
  login: () => import('../src/login/index.js').then((i) => i.expoLogin),
  logout: () => import('../src/logout/index.js').then((i) => i.expoLogout),
  register: () => import('../src/register/index.js').then((i) => i.expoRegister),
  whoami: () => import('../src/whoami/index.js').then((i) => i.expoWhoami),
};

const args = arg(
  {
    // Types
    '--version': Boolean,
    '--help': Boolean,
    // NOTE(EvanBacon): This is here to silence warnings from processes that
    // expect the global expo-cli.
    '--non-interactive': Boolean,

    // Aliases
    '-v': '--version',
    '-h': '--help',
  },
  {
    permissive: true,
  }
);

// Check if we are running `npx expo <subcommand>` or `npx expo`
const isSubcommand = !!(args._[0] && commands[args._[0]]);
const command = isSubcommand ? args._[0]! : defaultCmd;
const commandArgs = isSubcommand ? args._.slice(1) : args._;
const isCommandInspection =
  command === 'command' || command === 'command:ps' || command === 'command:events';

// Setup event logger output before any console output. This single install handles explicit
// LOG_EVENTS targets, parent IPC, and bounded command sessions in 2g's precedence order.
// Inspectors must not create sessions or mix their own events into JSON/JSONL output.
if (!isCommandInspection) {
  installEventLogger({
    command: args['--version']
      ? 'expo --version'
      : args['--help'] && !isSubcommand
        ? 'expo --help'
        : `expo ${command}`,
    metadata: {
      version: process.env.__EXPO_VERSION,
    },
  });
  if (!commandArgs.includes('--json')) {
    reportProgramStartup();
  }
}

if (args['--version']) {
  // Version is added in the build script.
  console.log(process.env.__EXPO_VERSION);
  process.exit(0);
}

if (args['--non-interactive']) {
  console.warn(chalk.yellow`  {bold --non-interactive} is not supported, use {bold $CI=1} instead`);
}

// Check Node.js version and issue a loud warning if it's too outdated
// This is sent to stderr (console.error) so it doesn't interfere with programmatic commands
const NODE_MIN = [22, 13, 0] as const;
const nodeVersion = process.version?.slice(1).split('.', 3).map(Number);
if (
  nodeVersion[0]! < NODE_MIN[0] ||
  (nodeVersion[0] === NODE_MIN[0] && nodeVersion[1]! < NODE_MIN[1])
) {
  console.error(
    chalk.red`{bold Node.js (${process.version}) is outdated and unsupported.}` +
      chalk.red` Please update to a newer Node.js LTS version (required: >=${NODE_MIN.join('.')})\n` +
      chalk.red`Go to: https://nodejs.org/en/download\n`
  );
}

// Handle `--help` flag
if (!isSubcommand && args['--help']) {
  const {
    login,
    logout,
    whoami,
    register,
    start,
    install,
    add,
    export: _export,
    config,
    customize,
    prebuild,
    'run:ios': runIos,
    'run:android': runAndroid,
    command: commandInspect,
    'command:ps': commandPs,
    'command:events': commandEvents,
    // NOTE(EvanBacon): Don't document this command as it's a temporary
    // workaround until we can use `expo export` for all production bundling.
    // https://github.com/expo/expo/pull/21396/files#r1121025873
    'export:embed': exportEmbed_unused,
    // The export:web command is deprecated. Hide it from the help prompt.
    'export:web': exportWeb_unused,
    // Other ignored commands, these are intentially not listed in the `--help` output
    run: _run,
    // NOTE(cedric): Still pending the migration to ESLint's flat config
    lint: _lint,
    compile: _compile,
    'compile:ios': _compileIos,
    'compile:android': _compileAndroid,
    serve,
    // All other commands
    ...others
  } = commands;

  console.log(chalk`
  {bold Usage}
    {dim $} npx expo <command>

  {bold Commands}
    ${Object.keys({ start, export: _export, ...others }).join(', ')}
    ${Object.keys({ 'run:ios': runIos, 'run:android': runAndroid, prebuild }).join(', ')}
    ${Object.keys({ install, customize, config, serve }).join(', ')}
    {dim ${Object.keys({ login, logout, whoami, register }).join(', ')}}

  {bold Agent Commands}
    ${Object.keys({ command: commandInspect, 'command:ps': commandPs, 'command:events': commandEvents }).join(', ')}
    Discover recorded Expo CLI sessions and replay structured events:
    {dim $} npx expo command:ps --active --json
    {dim $} npx expo command:events <session-id> --since 5m
    Add {bold --help} to either command for selectors and filtering options.

  {bold Options}
    --version, -v   Version number
    --help, -h      Usage info

  For more info run a command with the {bold --help} flag
    {dim $} npx expo start --help
`);

  process.exit(0);
}

// NOTE(EvanBacon): Squat some directory names to help with migration,
// users can still use folders named "send" or "eject" by using the fully qualified `npx expo start ./send`.
if (!isSubcommand) {
  const migrationMap: Record<string, string> = {
    init: 'npx create-expo-app',
    eject: 'npx expo prebuild',
    web: 'npx expo start --web',
    'start:web': 'npx expo start --web',
    'build:ios': 'eas build -p ios',
    'build:android': 'eas build -p android',
    'client:install:ios': 'npx expo start --ios',
    'client:install:android': 'npx expo start --android',
    doctor: 'npx expo-doctor',
    upgrade: 'https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/',
    'customize:web': 'npx expo customize',

    publish: 'eas update',
    'publish:set': 'eas update',
    'publish:rollback': 'eas update',
    'publish:history': 'eas update',
    'publish:details': 'eas update',

    'build:web': 'npx expo export:web',

    'credentials:manager': `eas credentials`,
    'fetch:ios:certs': `eas credentials`,
    'fetch:android:keystore': `eas credentials`,
    'fetch:android:hashes': `eas credentials`,
    'fetch:android:upload-cert': `eas credentials`,
    'push:android:upload': `eas credentials`,
    'push:android:show': `eas credentials`,
    'push:android:clear': `eas credentials`,
    url: `eas build:list`,
    'url:ipa': `eas build:list`,
    'url:apk': `eas build:list`,
    webhooks: `eas webhook`,
    'webhooks:add': `eas webhook:create`,
    'webhooks:remove': `eas webhook:delete`,
    'webhooks:update': `eas webhook:update`,

    'build:status': `eas build:list`,
    'upload:android': `eas submit -p android`,
    'upload:ios': `eas submit -p ios`,
  };

  // TODO: Log telemetry about invalid command used.
  const subcommand = args._[0];
  if (subcommand && subcommand in migrationMap) {
    const replacement = migrationMap[subcommand];
    console.log();
    const instruction = subcommand === 'upgrade' ? 'follow this guide' : 'use';
    console.log(
      chalk.yellow`  {gray $} {bold expo ${subcommand}} is not supported in the local CLI, please ${instruction} {bold ${replacement}} instead`
    );
    console.log();
    process.exit(1);
  }
  const deprecated = ['send', 'client:ios'];
  if (subcommand && deprecated.includes(subcommand)) {
    console.log();
    console.log(chalk.yellow`  {gray $} {bold expo ${subcommand}} is deprecated`);
    console.log();
    process.exit(1);
  }
}

// Push the help flag to the subcommand args.
if (args['--help']) {
  commandArgs.push('--help');
}

// Install exit hooks
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

// Child CLI invocations inherit this command, including those launched through build tools.
markAsParentCommand(`expo ${command}`);

commands[command]!().then((exec) => {
  exec(commandArgs);

  // NOTE(EvanBacon): Track some basic telemetry events indicating the command
  // that was run. This can be disabled with $EXPO_NO_TELEMETRY or DO_NOT_TRACK=1.
  // We do this to determine how well deprecations are going before removing a command.
  if (
    !isCommandInspection &&
    !boolish('EXPO_NO_TELEMETRY', false) &&
    process.env.DO_NOT_TRACK !== '1'
  ) {
    const { recordCommand } =
      require('../src/utils/telemetry') as typeof import('../src/utils/telemetry');
    recordCommand(command);
  }
});
