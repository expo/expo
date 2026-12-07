import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.unmock('node:child_process');
jest.unmock('node:fs');
jest.unmock('node:os');

const packageRoot = path.resolve(__dirname, '../..');
let directory: string;

beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-server-node-'));
  for (const entry of ['src', 'package.json', 'tsconfig.json']) {
    fs.cpSync(path.join(packageRoot, entry), path.join(directory, entry), { recursive: true });
  }
  fs.symlinkSync(path.join(packageRoot, 'node_modules'), path.join(directory, 'node_modules'));
  const { scripts } = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
  execFileSync(
    process.execPath,
    [
      path.resolve(packageRoot, '../@expo/internal-scripts/bin/expo-build'),
      '--base',
      directory,
      ...scripts.build.split(' ').slice(1),
    ],
    {
      cwd: packageRoot,
      env: { ...process.env, TURBO_HASH: 'node-adapters-test' },
      stdio: 'pipe',
      timeout: 20_000,
    }
  );
  fs.mkdirSync(path.join(directory, 'dist/server/_expo/functions'), { recursive: true });
  fs.writeFileSync(
    path.join(directory, 'dist/server/_expo/routes.json'),
    JSON.stringify({
      apiRoutes: [
        {
          file: '_expo/functions/hello+api.cjs',
          page: '/hello',
          namedRegex: '^/hello/?$',
          routeKeys: {},
        },
      ],
    })
  );
  fs.writeFileSync(
    path.join(directory, 'dist/server/_expo/functions/hello+api.cjs'),
    'module.exports = { GET: () => Response.json({ hello: "world" }) };'
  );
}, 30_000);

afterAll(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

function runNode(script: string) {
  return execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: directory,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 15_000,
  });
}

test('imports the built package and adapters in Node ESM', () => {
  runNode(`
    import assert from 'node:assert/strict';
    await import('expo-server');
    await import('expo-server/private');
    await import('expo-server/runtime/api');
    await import('expo-server/build/index');
    for (const adapter of ['bun', 'eas', 'express', 'http', 'netlify', 'vercel', 'workerd']) {
      const mod = await import('expo-server/adapter/' + adapter);
      assert.equal(typeof mod.createRequestHandler, 'function');
      await import('expo-server/vendor/' + adapter);
    }
  `);
});

test.each(['import', 'require'])('serves CommonJS routes with the %s adapter', (format) => {
  runNode(`
    import assert from 'node:assert/strict';
    import http from 'node:http';
    import { createRequire } from 'node:module';
    import path from 'node:path';
    const require = createRequire(path.resolve('package.json'));
    const { createRequestHandler } = ${format === 'import' ? 'await import' : 'require'}('expo-server/adapter/vercel');
    for (const build of ['dist/server', path.resolve('dist/server')]) {
      const handler = createRequestHandler({ build });
      const server = http.createServer((req, res) => {
        handler(req, res).catch(error => {
          res.statusCode = 500;
          res.end(error.stack);
        });
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      try {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/hello');
        const body = await response.text();
        assert.equal(response.status, 200, body);
        assert.deepEqual(JSON.parse(body), { hello: 'world' });
      } finally {
        await new Promise(resolve => server.close(resolve));
      }
    }
  `);
});
