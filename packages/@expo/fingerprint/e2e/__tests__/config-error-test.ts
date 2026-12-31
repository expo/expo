import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve(__dirname, '../../bin/cli.js');

it('reports a failing app.config.js instead of printing an incomplete fingerprint', async () => {
  const project = await fs.mkdtemp(path.join(os.tmpdir(), 'fingerprint-config-error-'));
  try {
    await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ name: 'example' }));
    const expo = path.join(project, 'node_modules/expo');
    await fs.mkdir(expo, { recursive: true });
    await fs.writeFile(
      path.join(expo, 'package.json'),
      JSON.stringify({ name: 'expo', version: '59.0.0' })
    );
    await fs.writeFile(
      path.join(expo, 'config.js'),
      `module.exports = require(${JSON.stringify(require.resolve('@expo/config'))});`
    );
    await fs.writeFile(
      path.join(project, 'app.config.js'),
      'throw new Error("Missing required build setting");'
    );

    const result = spawnSync(
      process.execPath,
      [cli, 'fingerprint:generate', '.', '--platform', 'android'],
      {
        cwd: project,
        encoding: 'utf8',
        env: { ...process.env, npm_config_offline: 'true' },
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Missing required build setting');
    expect(result.stdout).toBe('');
  } finally {
    await fs.rm(project, { recursive: true, force: true });
  }
});
