import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { createExpoStart } from '../../utils/expo';
import { linkNodeModulesAsync } from '../../utils/path';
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
  await linkNodeModulesAsync(path.join(getRouterE2ERoot(), 'node_modules'), projectRoot);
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
export default async function defaultAction() { return 'DEFAULT_ACTION'; }
export async function callReference(action: () => Promise<unknown>) { return action(); }
export { mappedAction as alias };
`
  );
  await fs.promises.writeFile(
    path.join(projectRoot, 'other-actions.ts'),
    '"use server"; export async function other() { return "OTHER_ACTION"; }'
  );
  await fs.promises.appendFile(
    path.join(projectRoot, 'client.tsx'),
    '\nexport { other } from "./other-actions";'
  );
  await fs.promises.writeFile(
    path.join(projectRoot, 'inline.ts'),
    `
export async function inlineAction() { 'use server'; return 'INLINE_ACTION'; }
export async function ordinaryExport() { return 'NOT_REGISTERED'; }
`
  );
  await expoStart.startAsync(['--host', 'localhost']);
  await expoStart.fetchBundleAsync('/');
  await expoStart.fetchBundleAsync('/client.tsx.bundle?platform=web&dev=true&lazy=false');
  await expoStart.fetchBundleAsync(
    '/inline.ts.bundle?platform=web&dev=true&resolver.environment=react-server&transform.environment=react-server'
  );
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

it('rejects unregistered server function exports', async () => {
  for (const id of [
    './actions.ts#*',
    './actions.ts#',
    './actions.ts#other',
    './inline.ts#ordinaryExport',
  ]) {
    const response = await post(id);
    expect(response.status).toBe(500);
    expect(await response.text()).toContain('Could not find server action');
  }
});

it('rejects server references in the request body to files without server functions', async () => {
  const body = await encodeReply([createServerReference('./ordinary.ts#ordinary', () => {})]);
  const response = await post('./actions.ts#callReference', body);
  expect(response.status).toBe(500);
  const text = await response.text();
  expect(text).toContain('registered by the compiler');
  expect(text).not.toContain('MODULE_LOADED');
});

it('rejects unregistered server function exports in the request body', async () => {
  for (const id of ['./actions.ts#*', './actions.ts#', './inline.ts#ordinaryExport']) {
    const body = await encodeReply([createServerReference(id, () => {})]);
    const response = await post('./actions.ts#callReference', body);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('NOT_REGISTERED');
  }
});

it('checks each body reference to a file that already loaded', async () => {
  const registered = await encodeReply([
    createServerReference('./inline.ts#_$$INLINE_ACTION', () => {}),
  ]);
  expect(await (await post('./actions.ts#callReference', registered)).text()).toContain(
    'INLINE_ACTION'
  );
  const unregistered = await encodeReply([
    createServerReference('./inline.ts#ordinaryExport', () => {}),
  ]);
  const response = await post('./actions.ts#callReference', unregistered);
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('NOT_REGISTERED');
});

it('keeps legitimate actions working after edits and revokes removed exports', async () => {
  expect(await (await post('./actions.ts#mappedAction')).text()).toContain('mapped action error');
  expect(await (await post('./inline.ts#_$$INLINE_ACTION')).text()).toContain('INLINE_ACTION');
  expect(await (await post('./actions.ts#default')).text()).toContain('DEFAULT_ACTION');
  expect(await (await post('./actions.ts#alias')).text()).toContain('mapped action error');
  const body = await encodeReply([
    createServerReference('./actions.ts#default', () => {}).bind(null),
  ]);
  expect(await (await post('./actions.ts#callReference', body)).text()).toContain('DEFAULT_ACTION');
  await fs.promises.writeFile(
    path.join(projectRoot, 'actions.ts'),
    '"use server"; export async function renamed() { return "UPDATED_ACTION"; }'
  );
  let updated = '';
  for (let attempt = 0; attempt < 50; attempt++) {
    updated = await (await post('./actions.ts#renamed')).text();
    if (updated.includes('UPDATED_ACTION')) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect(updated).toContain('UPDATED_ACTION');
  const removed = await post('./actions.ts#mappedAction');
  expect(removed.status).toBe(500);
  expect(await removed.text()).toContain('Could not find server action');
});
