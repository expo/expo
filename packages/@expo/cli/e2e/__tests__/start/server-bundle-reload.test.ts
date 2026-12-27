/* eslint-env jest */
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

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

    expo = createExpoStart({
      cwd: projectRoot,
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
});
