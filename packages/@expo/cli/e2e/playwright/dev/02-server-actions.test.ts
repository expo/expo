import { test, expect } from '@playwright/test';
import path from 'node:path';

import { clearEnv, restoreEnv } from '../../__tests__/export/export-side-effects';
import { getRouterE2ERoot } from '../../__tests__/utils';
import { createExpoStart } from '../../utils/expo';
import { mutateFile } from '../../utils/hmr';
import { sanitizeRSCPayloadString } from '../../utils/rsc';
import { pageCollectErrors, replayRequestText } from '../page';

test.beforeAll(() => clearEnv());
test.afterAll(() => restoreEnv());

const projectRoot = getRouterE2ERoot();
const testName = '02-server-actions';
const inputDir = 'dist-' + testName;
const actionsFile = path.join(
  projectRoot,
  '__e2e__',
  testName,
  'components/server-actions-in-file.tsx'
);

test.describe(inputDir, () => {
  test.describe.configure({ mode: 'serial' });

  const expoStart = createExpoStart({
    cwd: projectRoot,
    env: {
      NODE_ENV: 'development',
      EXPO_USE_STATIC: 'single',
      E2E_ROUTER_SRC: testName,
      E2E_SERVER_FUNCTIONS: '1',
      E2E_ROUTER_ASYNC: 'development',
      E2E_RSC_ENABLED: '1',
      TEST_SECRET_VALUE: 'test-secret',

      // Ensure CI is disabled otherwise the file watcher won't run.
      CI: '0',
    },
  });

  test.beforeAll('bundle and serve', async () => {
    console.time('expo start');
    await expoStart.startAsync();
    console.timeEnd('expo start');

    console.time('Eagerly bundled JS');
    await expoStart.fetchBundleAsync('/');
    console.timeEnd('Eagerly bundled JS');
  });
  test.afterAll(async () => {
    await expoStart.stopAsync();
  });

  test('renders RSC and calls server action', async ({ page }) => {
    // Listen for console logs and errors
    const pageErrors = pageCollectErrors(page);

    // Navigate to the app
    console.time('Open page');
    await page.goto(expoStart.url.href);
    console.timeEnd('Open page');

    // Wait until the page has loaded the RSC/function payload
    await page.waitForResponse((response) => {
      return new URL(response.url()).pathname.startsWith('/_flight/web/index.txt');
    });

    // Wait for the app to load
    await page.waitForSelector('[data-testid="index-text"]');

    // Get text of `index-server-date-rendered`
    const dateRendered = await page
      .locator('[data-testid="index-server-date-rendered"]')
      .textContent();

    // Ensure the server components don't exist yet..
    await expect(page.locator('[data-testid="server-action-props"]')).not.toBeVisible();

    // Observe network request
    const serverActionRequest = page.waitForRequest((request) => {
      const headers = request.headers();
      // console.log('request.url()', request.url(), request.method(), headers);
      return (
        // Server Actions can only be POST requests
        request.method() === 'POST' &&
        // When the server action returns JSX we use this header.
        headers['accept'] === 'text/x-component' &&
        // Framework headers
        headers['expo-platform'] === 'web' &&
        // Props from the server action
        request.postData() === '["c=0"]' &&
        // Expected URL location
        new URL(request.url()).pathname.startsWith('/_flight/web/ACTION_')
      );
    });

    // Call the server action
    await page.locator('[data-testid="call-jsx-server-action"]').click();

    const request = await serverActionRequest;
    const rscPayload = await replayRequestText(request);

    expect(sanitizeRSCPayloadString(rscPayload))
      .toBe(`1:I["node_modules/react-native-web/dist/exports/Text/index.js",["/node_modules/react-native-web/dist/exports/Text/index.js.bundle?platform=web&dev=true&hot=false&transform.asyncRoutes=true&transform.routerRoot=__e2e__%2F02-server-actions%2Fapp&modulesOnly=true&runModule=false&resolver.clientboundary=true&xRSC=1"],"",1]
0:{"_value":[["$","$L1",null,{"style":{"color":"darkcyan"},"testID":"server-action-props","children":"c=0"},null],["$","$L1",null,{"testID":"server-action-platform","children":"web"},null]]}
`);

    // Ensure the server date didn't change...
    await expect(page.locator('[data-testid="index-server-date-rendered"]')).toHaveText(
      dateRendered!
    );

    // Look for the new JSX...
    await expect(page.locator('[data-testid="server-action-props"]')).toHaveText('c=0');
    await expect(page.locator('[data-testid="server-action-platform"]')).toHaveText('web');

    // Update the props and call again...
    await page.locator('[data-testid="update-jsx-server-action-props"]').click();
    await page.locator('[data-testid="call-jsx-server-action"]').click();

    // The new props should be represented in the server action
    await expect(page.locator('[data-testid="server-action-props"]')).toHaveText('c=1');

    // Ensure there are no detected thrown or logged errors
    expect(pageErrors.all).toEqual([]);
  });

  // Regression: a missing named export used to fall through to `mod` itself
  test('responds with a clear error when the action name does not exist on the resolved module', async ({
    page,
  }) => {
    await page.goto(expoStart.url.href);
    await page.waitForSelector('[data-testid="index-text"]');

    // Capture a real request so the file-path portion is guaranteed to be valid
    const realRequest = page.waitForRequest((request) => {
      return (
        request.method() === 'POST' &&
        new URL(request.url()).pathname.startsWith('/_flight/web/ACTION_')
      );
    });
    await page.locator('[data-testid="call-jsx-server-action"]').click();
    const captured = await realRequest;

    const adversarial = new URL(captured.url());
    adversarial.pathname = adversarial.pathname.replace(
      /\/[^/]+\.txt$/,
      '/__definitely_not_an_export__.txt'
    );

    const headers = { ...captured.headers() };
    delete headers.connection;
    delete headers['content-length'];
    delete headers.host;

    const response = await fetch(adversarial.href, {
      method: 'POST',
      headers,
      body: captured.postData() ?? '[]',
    });
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toContain('Could not find server action');
    expect(body).not.toMatch(/is not a function/);
  });

  test('refetches server components once after an edit to a server function file', async ({
    page,
  }) => {
    await page.goto(expoStart.url.href);
    // Wait for a server function result, so that the edited file is in two loaded server bundles
    await expect(page.getByTestId('server-action-headers')).toBeVisible();

    const refetches: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/_flight/web/index.txt') {
        refetches.push(request.url());
      }
    });

    try {
      await mutateFile(actionsFile, (contents) => contents.replace('>Hey<', '>Hey again<'));

      await expect(page.getByText('Hey again')).toBeVisible();
      // Leave time for a duplicate refetch
      await page.waitForTimeout(750);
      expect(refetches).toHaveLength(1);
    } finally {
      await mutateFile(actionsFile, (contents) => contents.replace('>Hey again<', '>Hey<'));
    }
  });
});
