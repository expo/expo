/* eslint-env jest */
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { createExpoStart } from '../../utils/expo';
import { linkNodeModulesAsync } from '../../utils/path';
import { getRouterE2ERoot, getTemporaryPath } from '../utils';

async function pollUntil<T>(
  attempt: () => Promise<T | undefined>,
  timeoutMs = 10_000,
  description = 'condition'
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await attempt();
    if (value !== undefined) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

describe('server bundle reuse and edits in expo start', () => {
  let projectRoot = getTemporaryPath();
  let expo: ReturnType<typeof createExpoStart>;
  let metroOutput = '';

  function countBundledEvents(pattern: RegExp): number {
    return (metroOutput.match(pattern) ?? []).length;
  }

  beforeAll(async () => {
    await fs.promises.cp(
      path.join(__dirname, '../../fixtures/with-server-artifacts'),
      projectRoot,
      {
        recursive: true,
      }
    );
    projectRoot = await fs.promises.realpath(projectRoot);
    await linkNodeModulesAsync(path.join(getRouterE2ERoot(), 'node_modules'), projectRoot);

    await fs.promises.writeFile(path.join(projectRoot, 'app/+html.tsx'), makeHtmlSource('doc-v1'));
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/stateful+api.ts'),
      makeStatefulApiSource('v1')
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'delayed-helper.ts'),
      `export const helperValue = 'delayed-helper-ok';\n`
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/delayed-require+api.ts'),
      `export async function GET(request: Request): Promise<Response> {
  const gate = new URL(request.url).searchParams.get('gate');
  if (gate) {
    await fetch(gate);
  }
  const { helperValue } = require('../delayed-helper');
  return Response.json({ helperValue });
}
`
    );

    await fs.promises.writeFile(
      path.join(projectRoot, 'app/cached-api+api.ts'),
      makeStatefulApiSource('cached-v1')
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/burst+api.ts'),
      makeStatefulApiSource('burst-v1')
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/barrier+api.ts'),
      makeStatefulApiSource('barrier-v1')
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/syntax-recovery+api.ts'),
      makeStatefulApiSource('syntax-v1')
    );

    expo = createExpoStart({
      cwd: projectRoot,
      onOutput(chunk) {
        metroOutput += stripVTControlCharacters(chunk);
      },
      env: {
        NODE_ENV: 'development',
        CI: '0',
        EXPO_NO_TYPESCRIPT_SETUP: '1',
      },
    });
    await expo.startAsync(['--host', 'localhost']);
  });

  afterAll(async () => {
    await expo?.stopAsync(true);
    await fs.promises.rm(projectRoot, { recursive: true, force: true });
  });

  function makeHtmlSource(marker: string): string {
    return `
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en" data-doc=${JSON.stringify(marker)}>
      <head>
        <meta charSet="utf-8" />
      </head>
      <body>{children}</body>
    </html>
  );
}
`;
  }

  function makeStatefulApiSource(version: string): string {
    return `
const instanceId = Math.random().toString(36).slice(2);
let calls = 0;
const hooks = ((globalThis as any).__expoReloadTestHooks ??= []);
hooks.push(instanceId);

export async function GET(): Promise<Response> {
  return Response.json({
    version: ${JSON.stringify(version)},
    instanceId,
    calls: ++calls,
    hookCount: hooks.length,
  });
}
`;
  }

  it('reuses evaluated API routes across requests and resets globals on edits', async () => {
    const first = await (await expo.fetchAsync('/stateful')).json();
    expect(first.version).toBe('v1');
    expect(first.calls).toBe(1);
    expect(first.hookCount).toBe(1);

    // Repeated requests without edits reuse the evaluated module rather than re-evaluating it
    const second = await (await expo.fetchAsync('/stateful')).json();
    expect(second.instanceId).toBe(first.instanceId);
    expect(second.calls).toBe(2);
    expect(second.hookCount).toBe(1);

    await fs.promises.writeFile(
      path.join(projectRoot, 'app/stateful+api.ts'),
      makeStatefulApiSource('v2')
    );

    const v2 = await pollUntil(
      async () => {
        const res = await expo.fetchAsync('/stateful');
        if (res.status !== 200) {
          return undefined;
        }
        const json = await res.json();
        return json.version === 'v2' ? json : undefined;
      },
      10_000,
      'edited API route v2 to serve'
    );
    expect(v2.instanceId).not.toBe(first.instanceId);
    expect(v2.calls).toBe(1);
    // Rotating to a fresh worker resets globalThis so import-time hooks do not stack across edits
    expect(v2.hookCount).toBe(1);
  });

  it('keeps an in-flight lazy require alive while a loader dependency is edited', async () => {
    // Prime the loader graph so editing data.ts triggers the loader file-change listener
    const beforeRes = await expo.fetchAsync('/');
    expect(beforeRes.status).toBe(200);
    await beforeRes.text();

    // Listen on /message so we wait for loader-invalidate rather than polling / before it fires
    const wsUrl = new URL('/message', expo.url);
    wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', (event) => reject(event), { once: true });
    });
    const loaderInvalidated = new Promise<void>((resolve) => {
      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.method === 'sendDevCommand' && msg.params?.name === 'loader-invalidate') {
            resolve();
          }
        } catch {}
      });
    });

    let gateEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      gateEntered = resolve;
    });
    let releaseGate!: () => void;
    const gateServer = http.createServer((_req, res) => {
      gateEntered();
      releaseGate = () => {
        res.statusCode = 200;
        res.end('ok');
      };
    });
    await new Promise<void>((resolve) => gateServer.listen(0, '127.0.0.1', resolve));
    const { port } = gateServer.address() as AddressInfo;

    try {
      const inFlight = expo.fetchAsync(`/delayed-require?gate=http://127.0.0.1:${port}`);
      await entered;

      // Edit the loader dependency while the API route is paused before its lazy require()
      await fs.promises.writeFile(
        path.join(projectRoot, 'data.ts'),
        "export const message = 'loader-during-inflight';\n"
      );
      await loaderInvalidated;

      releaseGate();
      const apiRes = await inFlight;
      expect(apiRes.status).toBe(200);
      await expect(apiRes.json()).resolves.toEqual({ helperValue: 'delayed-helper-ok' });

      const updatedHtml = await (await expo.fetchAsync('/')).text();
      expect(updatedHtml).toContain('loader-during-inflight');
    } finally {
      ws.close();
      releaseGate?.();
      gateServer.closeAllConnections();
      await new Promise<void>((resolve) => gateServer.close(() => resolve()));
    }
  });

  it('picks up edits to a loader, page component, and +html.tsx while preserving middleware headers', async () => {
    const initialRes = await expo.fetchAsync('/');
    expect(initialRes.status).toBe(200);
    expect(initialRes.headers.get('x-esm-middleware')).toBe('true');
    const initialHtml = await initialRes.text();
    expect(initialHtml).toContain('data-doc="doc-v1"');

    await fs.promises.writeFile(
      path.join(projectRoot, 'data.ts'),
      "export const message = 'loader-edited-v2';\n"
    );
    await pollUntil(
      async () => {
        const html = await (await expo.fetchAsync('/')).text();
        return html.includes('loader-edited-v2') ? html : undefined;
      },
      10_000,
      'loader edit to appear in SSR HTML'
    );

    await fs.promises.writeFile(
      path.join(projectRoot, 'app/index.tsx'),
      `import { useLoaderData } from 'expo-router';
import { Text } from 'react-native';

export async function loader() {
  const { message } = await import('../data');
  return { message };
}

export default function Index() {
  const data = useLoaderData<typeof loader>();
  return <Text>page-edited:{data.message}</Text>;
}
`
    );
    await pollUntil(
      async () => {
        const html = await (await expo.fetchAsync('/')).text();
        return html.includes('page-edited:') ? html : undefined;
      },
      10_000,
      'page edit to appear in SSR HTML'
    );

    await fs.promises.writeFile(path.join(projectRoot, 'app/+html.tsx'), makeHtmlSource('doc-v2'));
    const updatedRes = await pollUntil(
      async () => {
        const res = await expo.fetchAsync('/');
        const html = await res.text();
        return html.includes('data-doc="doc-v2"') ? res : undefined;
      },
      10_000,
      '+html.tsx edit to appear in SSR HTML'
    );
    expect(updatedRes.headers.get('x-esm-middleware')).toBe('true');
  });

  it('skips re-serialization on unchanged requests, coalesces cold bursts, and revalidates on watched edits', async () => {
    // Prime `/` and a dedicated API route, then wait for stdout to flush their builds before counting
    const initialRes = await expo.fetchAsync('/');
    expect(initialRes.status).toBe(200);
    await initialRes.text();
    const cachedApiBefore = await (await expo.fetchAsync('/cached-api')).json();
    expect(cachedApiBefore.version).toBe('cached-v1');
    await pollUntil(
      async () =>
        countBundledEvents(/Bundled .*render\.js/g) > 0 &&
        countBundledEvents(/Bundled .*cached-api\+api\.ts/g) > 0 &&
        countBundledEvents(/Bundled .*index\.tsx/g) > 0
          ? true
          : undefined,
      10_000,
      'initial bundle logs to flush'
    );

    const renderBuildsBefore = countBundledEvents(/Bundled .*render\.js/g);
    const loaderBuildsBefore = countBundledEvents(/Bundled .*index\.tsx/g);
    const cachedApiBuildsBefore = countBundledEvents(/Bundled .*cached-api\+api\.ts/g);

    // Repeated unchanged requests to `/` and `/cached-api` must not trigger additional builds
    for (let i = 0; i < 5; i++) {
      const pageRes = await expo.fetchAsync('/');
      expect(pageRes.status).toBe(200);
      await pageRes.text();
      const apiRes = await expo.fetchAsync('/cached-api');
      expect(apiRes.status).toBe(200);
      expect((await apiRes.json()).version).toBe('cached-v1');
    }

    // Cold burst of 20 overlapping requests to `/burst` coalesces into a single build
    const burstResponses = await Promise.all(
      Array.from({ length: 20 }, () => expo.fetchAsync('/burst'))
    );
    const burstBodies = await Promise.all(
      burstResponses.map(async (res) => {
        expect(res.status).toBe(200);
        return await res.json();
      })
    );
    expect(new Set(burstBodies.map((body) => body.instanceId)).size).toBe(1);

    // Fetch a distinct cold route after the burst and wait for its build log as a FIFO stdout barrier
    const barrierRes = await expo.fetchAsync('/barrier');
    expect(barrierRes.status).toBe(200);
    await barrierRes.json();
    await pollUntil(
      async () => (countBundledEvents(/Bundled .*barrier\+api\.ts/g) > 0 ? true : undefined),
      10_000,
      'barrier+api.ts build log to flush'
    );

    expect(countBundledEvents(/Bundled .*render\.js/g)).toBe(renderBuildsBefore);
    expect(countBundledEvents(/Bundled .*index\.tsx/g)).toBe(loaderBuildsBefore);
    expect(countBundledEvents(/Bundled .*cached-api\+api\.ts/g)).toBe(cachedApiBuildsBefore);
    expect(countBundledEvents(/Bundled .*burst\+api\.ts/g)).toBe(1);

    // Editing a watched file revalidates cleanly, and subsequent unchanged loads hit cache again
    await fs.promises.writeFile(
      path.join(projectRoot, 'data.ts'),
      "export const message = 'revalidated-after-edit';\n"
    );
    await pollUntil(
      async () => {
        const html = await (await expo.fetchAsync('/')).text();
        return html.includes('revalidated-after-edit') ? html : undefined;
      },
      10_000,
      'data.ts edit to appear on /'
    );
    await pollUntil(
      async () =>
        countBundledEvents(/Bundled .*index\.tsx/g) >= loaderBuildsBefore + 1 ? true : undefined,
      10_000,
      'revalidated index.tsx build log to flush'
    );
    const loaderBuildsAfterEdit = countBundledEvents(/Bundled .*index\.tsx/g);
    for (let i = 0; i < 5; i++) {
      const res = await expo.fetchAsync('/');
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('revalidated-after-edit');
    }
    expect(countBundledEvents(/Bundled .*index\.tsx/g)).toBe(loaderBuildsAfterEdit);
  });

  it('invalidates cached bundles on syntax errors and recovers once fixed', async () => {
    const initial = await (await expo.fetchAsync('/syntax-recovery')).json();
    expect(initial.version).toBe('syntax-v1');

    await fs.promises.writeFile(
      path.join(projectRoot, 'app/syntax-recovery+api.ts'),
      'export async function GET( { invalid syntax\n'
    );
    await pollUntil(
      async () => {
        const res = await expo.fetchAsync('/syntax-recovery');
        await res.text();
        return res.status === 500 ? true : undefined;
      },
      10_000,
      'broken API route to return 500'
    );
    const repeatedError = await expo.fetchAsync('/syntax-recovery');
    expect(repeatedError.status).toBe(500);
    await repeatedError.text();

    await fs.promises.writeFile(
      path.join(projectRoot, 'app/syntax-recovery+api.ts'),
      makeStatefulApiSource('syntax-v2')
    );
    const recovered = await pollUntil(
      async () => {
        const res = await expo.fetchAsync('/syntax-recovery');
        if (res.status !== 200) {
          await res.text();
          return undefined;
        }
        const json = await res.json();
        return json.version === 'syntax-v2' ? json : undefined;
      },
      10_000,
      'fixed API route to recover with syntax-v2'
    );
    expect(recovered.version).toBe('syntax-v2');
  });
});

describe('custom Metro serializer caching and watched JSON revalidation in expo start', () => {
  let projectRoot = getTemporaryPath();
  let expo: ReturnType<typeof createExpoStart>;
  let metroOutput = '';

  function countBundledEvents(pattern: RegExp): number {
    return (metroOutput.match(pattern) ?? []).length;
  }

  beforeAll(async () => {
    await fs.promises.cp(
      path.join(__dirname, '../../fixtures/with-server-artifacts'),
      projectRoot,
      {
        recursive: true,
      }
    );
    projectRoot = await fs.promises.realpath(projectRoot);
    await linkNodeModulesAsync(path.join(getRouterE2ERoot(), 'node_modules'), projectRoot);

    await fs.promises.writeFile(
      path.join(projectRoot, 'custom-options.json'),
      JSON.stringify({ tag: 'json-v1' })
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'metro.config.js'),
      `const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const baseSerializer = config.serializer.customSerializer;
config.serializer.customSerializer = async (entryPoint, preModules, graph, options) => {
  const { tag } = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'custom-options.json'), 'utf8')
  );
  const result = await baseSerializer(entryPoint, preModules, graph, options);
  const prelude = 'globalThis.__CUSTOM_SERIALIZER_TAG = ' + JSON.stringify(tag) + ';\\n';
  if (typeof result === 'string') {
    return prelude + result;
  }
  if (result && typeof result === 'object' && typeof result.code === 'string') {
    return { ...result, code: prelude + result.code };
  }
  return result;
};
module.exports = config;
`
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/custom-tag+api.ts'),
      `export async function GET(): Promise<Response> {
  return Response.json({ tag: (globalThis as any).__CUSTOM_SERIALIZER_TAG ?? null });
}
`
    );
    await fs.promises.writeFile(
      path.join(projectRoot, 'app/custom-barrier+api.ts'),
      `export async function GET(): Promise<Response> {
  return Response.json({ ok: true });
}
`
    );

    expo = createExpoStart({
      cwd: projectRoot,
      onOutput(chunk) {
        metroOutput += stripVTControlCharacters(chunk);
      },
      env: {
        NODE_ENV: 'development',
        CI: '0',
        EXPO_NO_TYPESCRIPT_SETUP: '1',
      },
    });
    await expo.startAsync(['--host', 'localhost']);
  });

  afterAll(async () => {
    await expo?.stopAsync();
    await fs.promises.rm(projectRoot, { recursive: true, force: true });
  });

  it('caches unchanged loads and coalesces bursts for a custom serializer while revalidating when an unimported project-root JSON file changes', async () => {
    // 1. Cold burst of overlapping requests builds custom-tag+api.ts once
    const coldBurst = await Promise.all(
      Array.from({ length: 10 }, () => expo.fetchAsync('/custom-tag'))
    );
    const coldBodies = await Promise.all(
      coldBurst.map(async (res) => {
        expect(res.status).toBe(200);
        return await res.json();
      })
    );
    expect(coldBodies.every((b) => b.tag === 'json-v1')).toBe(true);

    // 2. Repeated unchanged loads hit cache with 0 additional builds
    for (let i = 0; i < 5; i++) {
      const res = await expo.fetchAsync('/custom-tag');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ tag: 'json-v1' });
    }

    // FIFO stdout barrier so any queued bundle logs have flushed
    const barrierRes = await expo.fetchAsync('/custom-barrier');
    expect(barrierRes.status).toBe(200);
    await barrierRes.json();
    await pollUntil(
      async () => (countBundledEvents(/Bundled .*custom-barrier\+api\.ts/g) > 0 ? true : undefined),
      10_000,
      'custom-barrier+api.ts build log to flush'
    );
    expect(countBundledEvents(/Bundled .*custom-tag\+api\.ts/g)).toBe(1);

    // 3. Editing an unimported project-root JSON file invalidates the custom serializer cache immediately
    await fs.promises.writeFile(
      path.join(projectRoot, 'custom-options.json'),
      JSON.stringify({ tag: 'json-v2' })
    );
    const updated = await pollUntil(
      async () => {
        const res = await expo.fetchAsync('/custom-tag');
        if (res.status !== 200) {
          await res.text();
          return undefined;
        }
        const json = await res.json();
        return json.tag === 'json-v2' ? json : undefined;
      },
      10_000,
      'custom serializer to pick up json-v2 after custom-options.json edit'
    );
    expect(updated).toEqual({ tag: 'json-v2' });
  });

  it('keeps caching enabled for custom serializers under CI=1 when reloads are disabled', async () => {
    let ciProjectRoot = getTemporaryPath();
    let ciMetroOutput = '';
    await fs.promises.cp(
      path.join(__dirname, '../../fixtures/with-server-artifacts'),
      ciProjectRoot,
      { recursive: true }
    );
    ciProjectRoot = await fs.promises.realpath(ciProjectRoot);
    await linkNodeModulesAsync(path.join(getRouterE2ERoot(), 'node_modules'), ciProjectRoot);

    await fs.promises.writeFile(
      path.join(ciProjectRoot, 'custom-options.json'),
      JSON.stringify({ tag: 'ci-v1' })
    );
    await fs.promises.writeFile(
      path.join(ciProjectRoot, 'metro.config.js'),
      `const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const baseSerializer = config.serializer.customSerializer;
config.serializer.customSerializer = async (entryPoint, preModules, graph, options) => {
  const { tag } = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'custom-options.json'), 'utf8')
  );
  const result = await baseSerializer(entryPoint, preModules, graph, options);
  const prelude = 'globalThis.__CUSTOM_SERIALIZER_TAG = ' + JSON.stringify(tag) + ';\\n';
  if (typeof result === 'string') {
    return prelude + result;
  }
  if (result && typeof result === 'object' && typeof result.code === 'string') {
    return { ...result, code: prelude + result.code };
  }
  return result;
};
module.exports = config;
`
    );
    await fs.promises.writeFile(
      path.join(ciProjectRoot, 'app/custom-tag+api.ts'),
      `export async function GET(): Promise<Response> {
  return Response.json({ tag: (globalThis as any).__CUSTOM_SERIALIZER_TAG ?? null });
}
`
    );
    await fs.promises.writeFile(
      path.join(ciProjectRoot, 'app/custom-barrier+api.ts'),
      `export async function GET(): Promise<Response> {
  return Response.json({ ok: true });
}
`
    );

    const ciExpo = createExpoStart({
      cwd: ciProjectRoot,
      onOutput(chunk) {
        ciMetroOutput += stripVTControlCharacters(chunk);
      },
      env: {
        NODE_ENV: 'development',
        CI: '1',
        EXPO_NO_TYPESCRIPT_SETUP: '1',
      },
    });
    try {
      await ciExpo.startAsync(['--host', 'localhost']);
      const burst = await Promise.all(
        Array.from({ length: 10 }, () => ciExpo.fetchAsync('/custom-tag'))
      );
      for (const res of burst) {
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ tag: 'ci-v1' });
      }
      for (let i = 0; i < 3; i++) {
        const res = await ciExpo.fetchAsync('/custom-tag');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ tag: 'ci-v1' });
      }
      const barrierRes = await ciExpo.fetchAsync('/custom-barrier');
      expect(barrierRes.status).toBe(200);
      await barrierRes.json();
      await pollUntil(
        async () =>
          (ciMetroOutput.match(/Bundled .*custom-barrier\+api\.ts/g) ?? []).length > 0
            ? true
            : undefined,
        10_000,
        'custom-barrier+api.ts build log to flush under CI=1'
      );
      expect((ciMetroOutput.match(/Bundled .*custom-tag\+api\.ts/g) ?? []).length).toBe(1);
    } finally {
      await ciExpo.stopAsync();
      await fs.promises.rm(ciProjectRoot, { recursive: true, force: true });
    }
  });
});
