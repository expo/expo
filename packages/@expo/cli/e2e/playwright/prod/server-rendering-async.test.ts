import { test, expect, type BrowserContext } from '@playwright/test';

import { clearEnv, restoreEnv } from '../../__tests__/export/export-side-effects';
import { getServerTesterRoot } from '../../__tests__/utils';
import { createExpoServe, executeExpoAsync } from '../../utils/expo';
import { pageCollectErrors } from '../page';

test.beforeAll(() => clearEnv());
test.afterAll(() => restoreEnv());

const projectRoot = getServerTesterRoot();
test.describe.configure({ mode: 'serial' });

const outputDir = 'dist-server-rendering-async-playwright';
test.describe('server rendering with async routes in production', () => {
  const expoServe = createExpoServe({
    cwd: projectRoot,
    env: {
      NODE_ENV: 'production',
      TEST_SECRET_KEY: 'test-secret-key',
    },
  });

  async function getLazyAboutChunks(context: BrowserContext) {
    const probe = await context.newPage();
    try {
      await probe.goto(new URL('/rendering/links', expoServe.url).href);
      await probe.getByTestId('route-links-mounted').waitFor({ state: 'attached' });
      const scripts: string[] = [];
      probe.on('request', (request) => {
        if (request.resourceType() === 'script') scripts.push(request.url());
      });
      await probe.getByTestId('links-one').click();
      await expect(probe.getByTestId('content')).toHaveText('About');
      return scripts;
    } finally {
      await probe.close();
    }
  }

  test.beforeAll(async () => {
    console.time('expo export');
    await executeExpoAsync(projectRoot, ['export', '-p', 'web', '--output-dir', outputDir], {
      env: {
        NODE_ENV: 'production',
        E2E_ROUTER_WEB_OUTPUT: 'server',
        E2E_ROUTER_SPLIT_STRATEGY: 'granular',
        E2E_ROUTER_ASYNC: 'true',
      },
    });
    console.timeEnd('expo export');

    console.time('expo serve');
    await expoServe.startAsync([outputDir]);
    console.timeEnd('expo serve');
  });
  test.afterAll(async () => {
    await expoServe.stopAsync();
  });

  test('loads page without JavaScript errors', async ({ page }) => {
    const pageErrors = pageCollectErrors(page);
    const scripts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'script') scripts.push(request.url());
    });

    await page.goto(expoServe.url.href);
    await page.waitForSelector('[data-testid="index-text"]');

    expect(pageErrors.errors).toEqual([]);
    const readiness = await page.evaluate(() => {
      const runtime = globalThis as any;
      const urls = [...runtime.__expo_chunk_completion__] as string[];
      return { urls, ready: runtime.__loadBundleAsync.isReady(urls) };
    });
    expect(readiness.urls.length).toBeGreaterThan(0);
    expect(readiness.ready).toBe(true);
    expect(new Set(scripts).size).toBe(scripts.length);
    expect(pageErrors.logs.filter((log) => /hydration/i.test(log.text()))).toEqual([]);
  });

  test('boots the not-found page and navigates without reloading', async ({ page }) => {
    const pageErrors = pageCollectErrors(page);
    await page.goto(new URL('/missing/deep', expoServe.url).href);
    await expect(page.getByTestId('custom-404')).toBeVisible();

    await page.evaluate(() => {
      (window as any).__e2eMarker = 'alive';
    });
    await page.getByTestId('route-links-mounted').waitFor({ state: 'attached' });
    await page.getByTestId('not-found-home').click();
    await expect(page.getByTestId('index-text')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__e2eMarker)).toBe('alive');
    expect(pageErrors.errors).toEqual([]);
    expect(
      pageErrors.logs.filter((log) => /hydration|react\.dev\/errors/i.test(log.text()))
    ).toEqual([]);
  });

  test('rejects a script that loads without completing registration and permits retry', async ({
    page,
  }) => {
    const pageErrors = pageCollectErrors(page);
    await page.goto(new URL('/rendering/links', expoServe.url).href);
    await expect(page.getByTestId('links-one')).toBeVisible();
    const urls = await getLazyAboutChunks(page.context());
    const targetUrl = urls.find((url) => /\/about-[^/]+\.js$/.test(url))!;
    await page.addScriptTag({ url: targetUrl });
    const sharedUrl = await page.evaluate(
      (urls) =>
        urls.find(
          (url) =>
            url.includes('/__shared-') && !(globalThis as any).__loadBundleAsync.isReady([url])
        ),
      urls
    );
    expect(sharedUrl).toBeTruthy();
    await page.route(sharedUrl!, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'throw new Error("test: chunk registration failed");',
      })
    );
    const result = await page.evaluate(
      async (paths) => {
        const load = (globalThis as any).__loadBundleAsync;
        try {
          await load(paths);
          return { message: null, ready: load.isReady(paths) };
        } catch (error) {
          return { message: String(error), ready: load.isReady(paths) };
        }
      },
      [targetUrl, sharedUrl!]
    );
    expect(result.message).toContain('did not finish registering');
    expect(result.ready).toBe(false);

    await page.unroute(sharedUrl!);
    await page.evaluate(
      (paths) => (globalThis as any).__loadBundleAsync(paths),
      [targetUrl, sharedUrl!]
    );
    await page.getByTestId('links-one').click();
    await expect(page.getByTestId('content')).toHaveText('About');
    expect(pageErrors.errors.map((error) => error.message)).toEqual([
      'test: chunk registration failed',
    ]);
  });

  test('waits for shared registrations when the target factory is already present', async ({
    page,
  }) => {
    const pageErrors = pageCollectErrors(page);
    await page.goto(new URL('/rendering/links', expoServe.url).href);
    await expect(page.getByTestId('links-one')).toBeVisible();
    const urls = await getLazyAboutChunks(page.context());
    const targetUrl = urls.find((url) => /\/about-[^/]+\.js$/.test(url))!;
    expect(targetUrl).toBeTruthy();
    // Register the route before loading its shared dependency.
    await page.addScriptTag({ url: targetUrl });
    const missingUrls = await page.evaluate(
      (urls) =>
        urls.filter(
          (url) =>
            url.includes('/__shared-') && !(globalThis as any).__loadBundleAsync.isReady([url])
        ),
      urls
    );
    expect(missingUrls.length).toBeGreaterThan(0);
    let releaseSharedResponse!: () => void;
    let notifySharedRequest!: () => void;
    const sharedResponsePromise = new Promise<void>((resolve) => {
      releaseSharedResponse = resolve;
    });
    const sharedRequestPromise = new Promise<void>((resolve) => {
      notifySharedRequest = resolve;
    });
    await page.route(missingUrls[0]!, async (route) => {
      notifySharedRequest();
      await sharedResponsePromise;
      await route.continue();
    });
    try {
      await page.getByTestId('links-one').click();
      await sharedRequestPromise;
      expect(pageErrors.errors).toEqual([]);
    } finally {
      releaseSharedResponse();
    }
    await expect(page.getByTestId('content')).toHaveText('About');
    expect(pageErrors.errors).toEqual([]);
  });

  test('resolves async imports inside a web worker', async ({ page }) => {
    const pageErrors = pageCollectErrors(page);
    await page.goto(new URL('/workers/async-imports', expoServe.url).href);

    await expect(page.getByTestId('page-math')).toHaveText('4');
    await expect(page.getByTestId('page-shared-importer')).toHaveText('6');

    // A classic worker and a module worker run the same scenarios.
    for (const worker of ['worker', 'module-worker']) {
      await expect(page.getByTestId(`${worker}-worker-only`)).toHaveText('worker-only');
      await expect(page.getByTestId(`${worker}-shared-target`)).toHaveText('6');
      await expect(page.getByTestId(`${worker}-shared-importer`)).toHaveText('6');
      await expect(page.getByTestId(`${worker}-maybe-sync`)).toHaveText('maybe-sync-target');
      await expect(page.getByTestId(`${worker}-prefetch`)).toHaveText('prefetch-target');
    }
    expect(pageErrors.all).toEqual([]);
  });
});
