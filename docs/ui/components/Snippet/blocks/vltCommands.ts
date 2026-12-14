import type { PackageManagerCommandSet } from './Terminal';

const ENV_PREFIX = /^((?:\w+=\S+\s+)*)(.*)$/;

const NPM_TO_VLT: Record<string, string> = {
  init: 'init',
  install: 'install',
  i: 'install',
  uninstall: 'uninstall',
  remove: 'uninstall',
  rm: 'uninstall',
  run: 'run',
  start: 'run start',
  test: 'run test',
};

// vlx and vlt create read flags after the package name as their own, so pass them to
// the package after `--`.
function withFlagsAfterDashes(args: string[]) {
  const flagIndex = args.findIndex((arg, index) => index > 0 && arg.startsWith('-'));
  if (flagIndex !== -1 && args[flagIndex] !== '--') {
    return [...args.slice(0, flagIndex), '--', ...args.slice(flagIndex)];
  }
  return args;
}

function toVltSegment(segment: string): string | null {
  const [, env, command] = ENV_PREFIX.exec(segment) ?? ['', '', segment];
  const [bin, ...args] = command.split(' ');

  if (bin === 'npx') {
    return env + ['vlx', ...withFlagsAfterDashes(args)].join(' ');
  }
  if (bin !== 'npm') {
    return segment;
  }

  const [subcommand, ...rest] = args;
  if (subcommand === 'create') {
    return env + ['vlt', 'create', ...withFlagsAfterDashes(rest)].join(' ');
  }
  const vltSubcommand = NPM_TO_VLT[subcommand];
  return vltSubcommand ? env + ['vlt', vltSubcommand, ...rest].join(' ') : null;
}

function toVltLine(line: string): string | null {
  if (!line.startsWith('$')) {
    return line;
  }
  const parts = line
    .slice(1)
    .trim()
    .split(/( && | \|\| | ; )/)
    .map((part, index) => (index % 2 === 0 ? toVltSegment(part) : part));
  return parts.every(part => part !== null) ? `$ ${parts.join('')}` : null;
}

/**
 * Builds the vlt lines from the npm lines. Returns `undefined` when a line uses an npm
 * command that vlt has no equivalent for, so the snippet shows no vlt tab.
 */
export function toVltCommands(npmLines: string[]): string[] | undefined {
  const lines = npmLines.map(toVltLine);
  return lines.every(line => line !== null) ? lines : undefined;
}

/**
 * Adds a vlt entry built from the npm entry, unless the snippet already has one.
 */
export function withVltCommands(cmd: string[] | PackageManagerCommandSet) {
  if (Array.isArray(cmd) || cmd.vlt || !cmd.npm) {
    return cmd;
  }
  const vlt = toVltCommands(cmd.npm);
  return vlt ? { ...cmd, vlt } : cmd;
}
