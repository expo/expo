const { spawnSync } = require('node:child_process');
const path = require('node:path');

const result = spawnSync(
  process.execPath,
  [path.resolve(__dirname, '../../bin/cli.js'), '--help'],
  { encoding: 'utf8' }
);

if (result.error) {
  throw result.error;
}
if (result.status !== 0 || !result.stderr.includes('[ci-diagnostic]')) {
  throw new Error(
    'The CLI diagnostic collector did not start. Set NODE_OPTIONS in the test step environment and check EXPO_CI_DIAGNOSTIC_DIR.'
  );
}
