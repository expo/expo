import spawnAsync from '@expo/spawn-async';

/**
 * @param {string} command
 * @param {string[]} [params]
 * @param {{ cwd?: string }} [options]
 */
export async function commandRunner(command, params = [], { cwd } = {}) {
  return await spawnAsync(command, params, {
    stdio: 'inherit',
    cwd: cwd ?? process.cwd(),
  }).catch((error) => {
    console.error(`Command failed: ${command} ${params.join(' ')}`);
    if (error.message) {
      console.error(error.message);
    }
    process.exit(error.status || error.code || 1);
  });
}

/**
 * @param {string[]} params
 * @param {{ cwd?: string }} [options]
 */
export async function packageManagerExecAsync(params, { cwd } = {}) {
  let command = '';
  const args = [];

  const npmConfigUserAgent = process.env.npm_config_user_agent;
  if (npmConfigUserAgent?.includes('yarn')) {
    command = 'yarn';
    args.push(...params);
  } else if (npmConfigUserAgent?.includes('pnpm')) {
    command = 'pnpm';
    args.push(...params);
  } else if (npmConfigUserAgent?.includes('bun')) {
    command = 'bunx';
    args.push(...params);
  } else {
    command = 'npx';
    args.push(...params);
  }

  return commandRunner(command, args, { cwd });
}

/**
 * @param {string[]} params
 * @param {{ cwd?: string }} [options]
 */
export async function packageManagerRunAsync(params, { cwd } = {}) {
  let command = '';
  const args = [];

  const npmConfigUserAgent = process.env.npm_config_user_agent;
  if (npmConfigUserAgent?.includes('yarn')) {
    command = 'yarn';
    args.push(...params);
  } else if (npmConfigUserAgent?.includes('pnpm')) {
    command = 'pnpm';
    args.push('run', ...params);
  } else if (npmConfigUserAgent?.includes('bun')) {
    command = 'bun';
    args.push('run', ...params);
  } else {
    command = 'npm';
    args.push('run', ...params);
  }

  return commandRunner(command, args, { cwd });
}

export function getArgs() {
  return process.argv.slice(2);
}
