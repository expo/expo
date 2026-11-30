import { expect, test } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { stripVTControlCharacters } from 'node:util';

import { getRouterE2ERoot } from '../../__tests__/utils';
import { createExpoStart } from '../../utils/expo';
import { processCollectOutput } from '../../utils/process';

const projectRoot = getRouterE2ERoot();
const pluginPath = '/_expo/plugins/devtools-e2e';

function socketUrl(base: string | URL, path: string): string {
  const url = new URL(`${pluginPath}${path}`, base);
  url.protocol = 'ws:';
  return url.href;
}

test.describe('devtools-e2e', () => {
  test.describe.configure({ mode: 'serial' });

  const expoStart = createExpoStart({
    cwd: projectRoot,
    env: {
      __EXPO_E2E_TEST: '1',
      EXPO_NO_QR_CODE: '1',
      CI: '0',
    },
  });
  let output: ReturnType<typeof processCollectOutput>;

  test.beforeAll(async () => {
    const startPromise = expoStart.startAsync();

    await expect
      .poll(() => {
        try {
          expoStart.process;
          return true;
        } catch {
          return false;
        }
      })
      .toBe(true);

    output = processCollectOutput(expoStart.process);
    await startPromise;
  });

  test.afterAll(async () => {
    await expoStart.stopAsync(true);
  });

  test('prints the CLI banner title and plugin URL', async () => {
    await expect
      .poll(() => stripVTControlCharacters(output.all), { timeout: 30_000 })
      .toContain('Banner E2E');

    const terminalOutput = stripVTControlCharacters(output.all);
    const pluginUrl = terminalOutput.match(/(http:\/\/\S+\/_expo\/plugins\/devtools-e2e)/)?.[1];

    expect(pluginUrl).toBeDefined();
    expect(new URL(pluginUrl!).pathname).toBe(pluginPath);
  });

  test('opens the plugin webpage', async ({ page }) => {
    await page.goto(new URL(pluginPath, expoStart.url).href);

    await expect(page.getByRole('heading', { name: 'Hello from Expo DevTools' })).toBeVisible();
    await expect(page.getByText('This static page is served from the plugin.')).toBeVisible();
  });

  test('responds from the plugin API route directly', async () => {
    const response = await expoStart.fetchAsync(`${pluginPath}/api/hello`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    await expect(response.json()).resolves.toMatchObject({
      message: 'Hello from the plugin server! You sent a GET request.',
    });
  });

  test('connects and responds over the plugin webpage WebSocket button', async ({ page }) => {
    await page.goto(new URL(pluginPath, expoStart.url).href);

    await page.getByRole('button', { name: 'Open WebSocket' }).click();

    await expect(page.locator('#socket-log')).toContainText(
      'message: {"type":"welcome","message":"Connected to the Hello World plugin server.","pathname":"/ws","search":"?source=webpage"}'
    );
    await expect(page.locator('#socket-log')).toContainText(
      'message: {"type":"echo","message":"Hello from the webpage!"}'
    );
  });

  test('connects and responds over a dynamic WebSocket route from the request handler', async ({
    page,
  }) => {
    await page.goto(new URL(pluginPath, expoStart.url).href);

    await page.getByRole('button', { name: 'Open Dynamic WebSocket' }).click();

    await expect(page.locator('#dynamic-socket-log')).toContainText(
      'message: {"type":"welcome","message":"Connected to dynamic channel \\"e2e-channel\\".","pathname":"/ws/dynamic/e2e-channel","search":"?source=webpage"}'
    );
    await expect(page.locator('#dynamic-socket-log')).toContainText(
      'message: {"type":"echo","channel":"e2e-channel","message":"Hello from the dynamic webpage!"}'
    );
  });

  test('passes an error from an async dynamic WebSocket hook to onerror', async ({ page }) => {
    await page.goto(new URL(pluginPath, expoStart.url).href);

    const replies = await page.evaluate(
      (url) =>
        new Promise<string[]>((resolve, reject) => {
          const received: string[] = [];
          const socket = new WebSocket(url);
          // The first message is the welcome. Each next message waits for a reply, so the replies
          // arrive in a fixed order.
          socket.addEventListener('message', (event) => {
            received.push(event.data);
            if (received.length === 1) {
              socket.send('fail');
            } else if (received.length === 2) {
              socket.send('still open');
            } else {
              socket.close();
              resolve(received.slice(1));
            }
          });
          socket.addEventListener('close', () =>
            reject(new Error(`The socket closed after ${received.length} messages`))
          );
        }),
      socketUrl(expoStart.url, '/ws/dynamic/async-error')
    );

    expect(replies).toEqual([
      '{"type":"error","channel":"async-error","message":"The dynamic WebSocket hook failed on purpose."}',
      '{"type":"echo","channel":"async-error","message":"still open"}',
    ]);
  });

  test('refuses a dynamic WebSocket route to a page on another localhost port', async ({
    page,
  }) => {
    const otherOrigin = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>Another origin</title>');
    });
    await new Promise<void>((resolve) => otherOrigin.listen(0, '127.0.0.1', resolve));

    try {
      const { port } = otherOrigin.address() as AddressInfo;
      await page.goto(`http://127.0.0.1:${port}/`);

      const events = await page.evaluate(
        async ({ statusUrl, url }) => {
          // The dev server answers this page over HTTP, so a refused socket is not a network error.
          await fetch(statusUrl, { mode: 'no-cors' });
          return new Promise<string[]>((resolve) => {
            const received: string[] = [];
            const socket = new WebSocket(url);
            socket.addEventListener('open', () => {
              received.push('open');
              socket.close();
            });
            socket.addEventListener('error', () => received.push('error'));
            socket.addEventListener('close', () => {
              received.push('close');
              resolve(received);
            });
          });
        },
        {
          statusUrl: new URL('/status', expoStart.url).href,
          url: socketUrl(expoStart.url, '/ws/dynamic/other-origin'),
        }
      );

      expect(events).toEqual(['error', 'close']);
    } finally {
      await new Promise<void>((resolve) => otherOrigin.close(() => resolve()));
    }
  });
});
