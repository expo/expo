import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { createExpoStart } from '../../utils/expo';
import { getRouterE2ERoot, getTemporaryPath } from '../utils';

const { encodeReply, createServerReference } = createRequire(
  require.resolve('@expo/router-server/package.json')
)('react-server-dom-webpack/client.edge');

let projectRoot = getTemporaryPath();
const expoStart = createExpoStart({
  cwd: projectRoot,
  env: { NODE_ENV: 'development', TEST_RSC: '1', CI: '0', EXPO_NO_TYPESCRIPT_SETUP: '1' },
});

beforeAll(async () => {
  await fs.promises.cp(path.join(__dirname, '../../fixtures/with-server-artifacts'), projectRoot, {
    recursive: true,
  });
  projectRoot = await fs.promises.realpath(projectRoot);
  await fs.promises.symlink(
    path.join(getRouterE2ERoot(), 'node_modules'),
    path.join(projectRoot, 'node_modules'),
    'junction'
  );
  const configPath = path.join(projectRoot, 'app.config.ts');
  await fs.promises.writeFile(
    configPath,
    (await fs.promises.readFile(configPath, 'utf8')).replace(
      "reactServerComponentRoutes: process.env.TEST_RSC === '1'",
      'reactServerComponentRoutes: false'
    )
  );
  await fs.promises.writeFile(
    path.join(projectRoot, 'ordinary.ts'),
    'throw new Error("MODULE_LOADED"); export async function ordinary() {}'
  );
  await fs.promises.appendFile(
    path.join(projectRoot, 'actions.ts'),
    `
export async function callReference(action: () => Promise<unknown>) { return action(); }
`
  );
  await expoStart.startAsync(['--host', 'localhost']);
  await expoStart.fetchBundleAsync('/');
});

afterAll(async () => {
  await expoStart.stopAsync(true);
  await fs.promises.rm(projectRoot, { recursive: true, force: true });
});

function post(id: string, body: BodyInit = '[]') {
  const separator = id.lastIndexOf('#');
  return expoStart.fetchAsync(
    `/_flight/web/ACTION_${id.slice(0, separator)}/${id.slice(separator + 1)}.txt`,
    {
      method: 'POST',
      headers: { 'expo-platform': 'web' },
      body,
    }
  );
}

it('rejects server function ids in files without server functions', async () => {
  const response = await post('./ordinary.ts#ordinary');
  expect(response.status).toBe(500);
  expect(await response.text()).toContain('registered by the compiler');
});

it('rejects server references in the request body to files without server functions', async () => {
  const body = await encodeReply([createServerReference('./ordinary.ts#ordinary', () => {})]);
  const response = await post('./actions.ts#callReference', body);
  expect(response.status).toBe(500);
  const text = await response.text();
  expect(text).toContain('registered by the compiler');
  expect(text).not.toContain('MODULE_LOADED');
});

it('keeps registered server functions working', async () => {
  expect(await (await post('./actions.ts#mappedAction')).text()).toContain('mapped action error');
});
