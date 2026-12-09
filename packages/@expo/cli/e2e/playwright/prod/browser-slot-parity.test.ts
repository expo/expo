import { expect, test } from '@playwright/test';

import { getServerTesterRoot } from '../../__tests__/utils';
import { createExpoServe, executeExpoAsync } from '../../utils/expo';

const projectRoot = getServerTesterRoot();
const outputDir = 'dist-browser-slot-parity-playwright';
const expoServe = createExpoServe({ cwd: projectRoot });

type TestWindow = Window & {
  canGoBackInRouter?: () => boolean;
  compatibilityModuleLoaded?: boolean;
  singularMatcherCalled?: boolean;
};

test.beforeAll(async () => {
  await executeExpoAsync(projectRoot, ['export', '-p', 'web', '--output-dir', outputDir], {
    env: {
      NODE_ENV: 'production',
      E2E_ROUTER_WEB_OUTPUT: 'server',
      E2E_ROUTER_ASYNC: 'true',
      E2E_ROUTER_ROOT: './browser-slot',
    },
  });
  await expoServe.startAsync([outputDir]);
});

test.afterAll(async () => {
  await expoServe.stopAsync();
});

test.beforeEach(async ({ page }) => {
  await page.goto(new URL('/tickets/one', expoServe.url).href);
  await expect(page.locator('main[data-ready=true]')).toBeVisible();
  expect(await page.evaluate(() => history.state?.__expoRouterSlot?.index)).toBe(0);
});

test('preserves queued commands across the compatibility handoff', async ({ page }) => {
  await page.getByRole('button', { name: 'Open both' }).click();
  await expect(page.getByRole('heading', { name: 'Ticket three' })).toBeVisible();
});

test('preserves router Back after a browser-created hash entry', async ({ page }) => {
  await page.getByRole('button', { name: 'Open two' }).click();
  await expect(page.getByRole('heading', { name: 'Ticket two' })).toBeVisible();
  await page.getByRole('link', { name: 'Details' }).click();
  await expect(page).toHaveURL(/\/tickets\/two#details$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Ticket two' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ticket one' })).toBeVisible();
});

test('replaces the current browser entry when navigating to the same screen', async ({ page }) => {
  const length = await page.evaluate(() => history.length);
  await page.getByRole('button', { name: 'Change filter' }).click();
  await expect(page).toHaveURL(/\/tickets\/one\?filter=done$/);
  await expect(page.locator('output')).toHaveText('done');
  expect(await page.evaluate(() => history.length)).toBe(length);
});

test('uses StackRouter singular identity after handing off the current stack', async ({ page }) => {
  await page.getByRole('button', { name: 'Open two' }).click();
  await expect(page.getByRole('heading', { name: 'Ticket two' })).toBeVisible();
  await page.getByRole('button', { name: 'Open singular one' }).click();
  await expect(page.getByRole('heading', { name: 'Ticket one' })).toBeVisible();
  expect(await page.evaluate(() => (window as TestWindow).singularMatcherCalled)).toBe(true);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ticket two' })).toBeVisible();
  expect(await page.evaluate(() => (window as TestWindow).canGoBackInRouter?.())).toBe(false);
});

test('keeps the imperative router bound while the next screen awaits its loader', async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_expo/loaders/tickets/two', async (route) => {
    await gate;
    await route.continue();
  });
  await page.getByRole('button', { name: 'Open two' }).click();
  try {
    await expect(page.getByRole('heading', { name: 'Ticket one' })).toBeHidden();
    expect(await page.evaluate(() => (window as TestWindow).canGoBackInRouter?.())).toBe(true);
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { name: 'Ticket two' })).toBeVisible();
});

test('warms the compatibility destination on explicit prefetch', async ({ page }) => {
  expect(
    await page.evaluate(() => (window as TestWindow).compatibilityModuleLoaded)
  ).toBeUndefined();
  const loader = page.waitForResponse('**/_expo/loaders/compatibility/index');
  await page.getByRole('button', { name: 'Prefetch compatibility' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as TestWindow).compatibilityModuleLoaded))
    .toBe(true);
  expect((await loader).ok()).toBe(true);
  await page.getByRole('button', { name: 'Open compatibility' }).click();
  await expect(page.getByRole('heading', { name: 'Compatibility' })).toBeVisible();
});
