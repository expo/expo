import { test, type MobileFixtures } from '@e2e-dev/mobile';
import { expect, type TestFixtures } from 'e2e';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import {
  eas,
  events,
  marker,
  metrics,
  poll,
  property,
  session,
  spans,
  type Entry,
  type Span,
} from './eas-observe';

type Fixtures = Pick<TestFixtures, 'app' | 'screen'> & MobileFixtures;
const reactNavigation = process.env.OBSERVE_E2E_NAVIGATION === 'react-navigation';
const networkUrl = process.env.OBSERVE_E2E_HTTP_URL;
const updateId = process.env.OBSERVE_E2E_UPDATE_ID;

async function start(fixture: Fixtures, scenario: string) {
  const { app, device } = fixture;
  const runId = `${process.env.OBSERVE_E2E_RUN_ID ?? 'observe'}-${randomUUID()}`;
  const startedAt = new Date(Date.now() - 5000).toISOString();
  await app.open();
  await device.closeApp();
  async function open(phase = 'main') {
    const imageUrl = process.env.OBSERVE_E2E_IMAGE_URL;
    const params = new URLSearchParams({
      scenario,
      runId,
      phase,
      ...(networkUrl && { networkUrl }),
      ...(imageUrl && { imageUrl }),
    });
    const path =
      scenario === 'router' || scenario === 'ignored' ? 'examples/scenario' : 'e2e-scenario';
    if (path === 'examples/scenario') params.set('id', scenario);
    await device.openLink(`observe://${path}?${params}`);
    const { client, selection } = device.unstable_raw;
    if (selection.platform === 'ios') {
      const alert = await client.command.alert({ ...selection, action: 'get' });
      if (
        alert.launchConfirmationPrompt === true &&
        typeof alert.message === 'string' &&
        alert.message.includes('Observe')
      ) {
        await device.alert('accept');
      }
    }
  }

  await open();
  return { runId, startedAt, open };
}

async function run({ screen }: Fixtures) {
  await screen.getByTestId('observe-e2e-run').tap();
  await expect(screen.getByTestId('observe-e2e-status')).toHaveText('Ready');
}

function names(entries: Entry[]) {
  return entries.map((entry) => entry.name);
}

async function errorEntries(sessionId: string, runId: string, messages: string[]) {
  const messagesForRun = (entries: Entry[]) =>
    entries.filter((entry) => property(entry.properties, 'message')?.value.includes(runId));
  const result = await poll(
    `errors for ${runId}`,
    () => session(sessionId),
    ({ entries }) =>
      messages.every((message) =>
        messagesForRun(entries).some((entry) =>
          property(entry.properties, 'message')?.value.includes(message)
        )
      )
  );
  return messagesForRun(result.entries);
}

test(
  'Sends typed events, severity and global attributes',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'dispatch');
    await run(fixture);
    const { sessionId, environment } = await marker(runId);
    expect(environment).toBe('observe-tester-e2e');
    const [typed, cleared] = await Promise.all(
      ['typed', 'cleared'].map(async (name) => {
        const read = () => events(`observe-e2e.${name}`, sessionId);
        const matches = (entry: Awaited<ReturnType<typeof read>>[number]) =>
          property(entry.properties, 'run_id')?.value === runId;
        return (
          await poll(`${name} event for ${runId}`, read, (items) => items.some(matches))
        ).find(matches)!;
      })
    );
    expect(typed.severityText?.toLowerCase()).toBe('warn');
    expect(property(typed.properties, 'amount')).toEqual({
      key: 'amount',
      type: 'NUMBER',
      value: '42',
    });
    expect(property(typed.properties, 'enabled')).toEqual({
      key: 'enabled',
      type: 'BOOLEAN',
      value: 'true',
    });
    expect(property(typed.properties, 'suite_attribute')?.value).toBe('global');
    expect(property(cleared.properties, 'suite_attribute')).toBeUndefined();
  }
);

test(
  'Sends every event in a 120-event burst',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'burst');
    await run(fixture);
    const { sessionId } = await marker(runId);
    const read = async () =>
      (await events('observe-e2e.burst', sessionId)).filter(
        (event) => property(event.properties, 'run_id')?.value === runId
      );
    const records = await poll(
      `all 120 burst events for ${runId}`,
      read,
      (items) => items.length >= 120
    );
    expect(
      records
        .map((event) => Number(property(event.properties, 'index')?.value))
        .sort((a, b) => a - b)
    ).toEqual(Array.from({ length: 120 }, (_, index) => index));
  }
);

test(
  'Sends startup metrics and app metadata',
  { timeout: 270_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'startup');
    await run(fixture);
    await device.home();
    const { sessionId } = await marker(runId);
    const expected = ['ttr', 'tti'].map((name) => `expo.app_startup.${name}`);
    const launchMetrics = [
      'expo.app_startup.cold_launch_time',
      'expo.app_startup.warm_launch_time',
    ];
    const result = await poll(
      `startup metrics for ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        expected.every((name) => names(entries).includes(name)) &&
        entries.some((entry) => launchMetrics.includes(entry.name))
    );
    expect(result.metadata?.appVersion).toBeTruthy();
    expect(result.metadata?.appBuildNumber).toBeTruthy();
    for (const name of expected) {
      expect(result.entries.find((entry) => entry.name === name)?.value).toBeGreaterThanOrEqual(0);
    }
    const bundleTime = result.entries.find(
      (entry) => entry.name === 'expo.app_startup.bundle_load_time'
    );
    if (bundleTime) expect(bundleTime.value).toBeGreaterThanOrEqual(0);
  }
);

test(
  'Dispatches automatically on background and starts a new main session after restart',
  { timeout: 270_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId, open } = await start(fixture, 'background');
    await run(fixture);
    await device.home();
    const first = await marker(runId);
    await open('resumed');
    await run(fixture);
    await device.home();
    const resumed = await marker(runId, 'resumed');
    expect(resumed.sessionId).toBe(first.sessionId);
    if (device.unstable_raw.selection.platform === 'ios') {
      const firstForeground = property(first.properties, 'foreground_id')?.value;
      const secondForeground = property(resumed.properties, 'foreground_id')?.value;
      expect(firstForeground).toBeTruthy();
      expect(secondForeground).toBeTruthy();
      expect(secondForeground).not.toBe(firstForeground);
    }
    await device.closeApp();
    await open('restarted');
    await run(fixture);
    await device.home();
    expect((await marker(runId, 'restarted')).sessionId).not.toBe(first.sessionId);
  }
);

test(
  'Dispatches queued events after Android connectivity returns',
  { platforms: ['android'], tags: ['local-only'], timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'background');
    try {
      await fixture.device.setAirplaneMode(true);
      await run(fixture);
      await fixture.device.home();
      expect(
        (await events('observe-e2e.marker')).some(
          (entry) => property(entry.properties, 'run_id')?.value === runId
        )
      ).toBe(false);
    } finally {
      await fixture.device.setAirplaneMode(false);
    }
    await marker(runId);
  }
);

async function routerScenario(fixture: Fixtures, scenario: string) {
  const { screen, device } = fixture;
  const result = await start(fixture, scenario);
  await run(fixture);
  await screen.getByTestId('observe-e2e-router-navigate').tap();
  await expect(screen.getByTestId('observe-filtered-route')).toBeVisible();
  if (scenario === 'router') {
    // Observe drops the two-second TBT window if navigation or backgrounding interrupts it.
    await delay(2200);
    await screen.getByTestId('observe-e2e-router-back').tap();
    await expect(screen.getByTestId('observe-e2e-run')).toBeVisible();
    await screen.getByTestId('observe-e2e-router-modal').tap();
    await expect(screen.getByText('Modal screen')).toBeVisible();
    await screen.getByText('Close', { exact: true }).tap();
    await expect(screen.getByTestId('observe-e2e-run')).toBeVisible();
    await screen.getByTestId('observe-e2e-router-redirect').tap();
    await expect(screen.getByText('Mark as interactive', { exact: true })).toBeVisible();
  }
  await device.home();
  return result;
}

function routeParams(entry: Entry) {
  const params = entry.customParams?.routeParams;
  return typeof params === 'string' ? JSON.parse(params) : params;
}

function hasRoute(entry: Entry, runId: string) {
  return routeParams(entry)?.tab === runId;
}

function expectRedactedRoute(entry: Entry, runId: string) {
  expect(entry.routeName).toContain('[accountId]');
  expect(entry.customParams?.urlHidden).toBe(true);
  expect(entry.customParams?.url ?? null).toBeNull();
  expect(routeParams(entry)).toEqual({ userId: 'fixture-user', tab: runId });
}

test(
  'Sends Router timings and hides filtered route parameters and resolved URLs',
  {
    timeout: 270_000,
    skip: reactNavigation && 'The installed build uses standalone React Navigation',
  },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId, startedAt } = await routerScenario(fixture, 'router');
    const result = await poll(
      `Router metrics for ${runId}`,
      () => Promise.all(['nav_cold_ttr', 'nav_tti'].map((name) => metrics(name, startedAt))),
      (groups) => groups.every((items) => items.some((entry) => hasRoute(entry, runId)))
    );
    for (const items of result) {
      expectRedactedRoute(items.find((entry) => hasRoute(entry, runId))!, runId);
    }
    const { sessionId } = await marker(runId);
    const isBlockingTime = (entry: Entry) =>
      entry.name === 'expo.navigation.tbt' && hasRoute(entry, runId);
    const { entries } = await poll(
      `blocking time, warm return and modal navigation in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        entries.some(isBlockingTime) &&
        entries.some(
          (entry) =>
            entry.name === 'expo.navigation.warm_ttr' &&
            entry.routeName?.endsWith('/examples/scenario')
        ) &&
        entries.some(
          (entry) =>
            entry.name === 'expo.navigation.tti' && entry.routeName?.endsWith('/nested/modal')
        )
    );
    expectRedactedRoute(entries.find(isBlockingTime)!, runId);
  }
);

test(
  'Drops an ignored event and metric while collecting other navigation data',
  {
    timeout: 270_000,
    skip: reactNavigation && 'The installed build uses standalone React Navigation',
  },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId, startedAt } = await routerScenario(fixture, 'ignored');
    const { sessionId } = await marker(runId);
    await poll(
      `unfiltered navigation metric for ${runId}`,
      () => metrics('nav_cold_ttr', startedAt),
      (items) => items.some((entry) => hasRoute(entry, runId))
    );
    await delay(5000);
    expect((await metrics('nav_tti', startedAt)).some((entry) => hasRoute(entry, runId))).toBe(
      false
    );
    expect(
      (await events('observe-e2e.excluded', sessionId)).some(
        (entry) => property(entry.properties, 'run_id')?.value === runId
      )
    ).toBe(false);
  }
);

test(
  'Sends standalone React Navigation metrics',
  {
    timeout: 180_000,
    tags: ['local-only'],
    skip: !reactNavigation && 'Build with OBSERVE_E2E_NAVIGATION=react-navigation',
  },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId, startedAt } = await start(fixture, 'react-navigation');
    await fixture.screen.getByTestId('observe-e2e-native-navigate').tap();
    await expect(fixture.screen.getByTestId('observe-e2e-native-destination')).toBeVisible();
    await fixture.screen.getByTestId('observe-e2e-native-flush').tap();
    const result = await poll(
      `React Navigation TTI for ${runId}`,
      () => metrics('nav_tti', startedAt),
      (items) => items.some((entry) => hasRoute(entry, runId))
    );
    const entry = result.find((item) => hasRoute(item, runId))!;
    expect(entry.routeName).toContain('ObserveE2EDestination');
    expect(routeParams(entry)).toEqual({ tab: runId });
    expect(entry.customParams?.urlHidden).toBe(true);
  }
);

test(
  'Sends errors and feedback when ordinary events are sampled out',
  { timeout: 270_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'sampled');
    await run(fixture);
    const { sessionId } = await marker(runId);
    await errorEntries(sessionId, runId, ['Sampled error']);
    const isMatch = (entry: Awaited<ReturnType<typeof events>>[number]) =>
      property(entry.properties, 'run_id')?.value === runId;
    const feedbackMatches = (entry: Entry) => entry.name === 'expo.feedback' && isMatch(entry);
    const received = await poll(
      `feedback for ${runId}`,
      () => session(sessionId),
      ({ entries }) => entries.some(feedbackMatches)
    );
    const feedback = received.entries.find(feedbackMatches)!;
    const values = ['id', 'rating', 'scale.min', 'scale.max'].map(
      (key) => property(feedback.properties, `expo.feedback.${key}`)?.value
    );
    expect(values).toEqual(['observe-e2e', '4', '1', '5']);
    expect((await events('observe-e2e.excluded', sessionId)).some(isMatch)).toBe(false);
  }
);

test(
  'Sends reported errors, global handler errors and render boundary errors',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'errors');
    await run(fixture);
    await expect(fixture.screen.getByText('Boundary caught the error')).toBeVisible();
    await fixture.screen.getByTestId('observe-e2e-flush').tap();
    const { sessionId } = await marker(runId);
    const entries = await errorEntries(sessionId, runId, [
      'Caught error',
      'Non-Error throw',
      'Global handler error',
      'Render error',
    ]);
    const details = await Promise.all(
      entries.map(({ id }) => eas<{ type: string; event: { isFatal?: boolean } }>('event', id))
    );
    expect(details.every(({ type, event }) => type === 'error' && event.isFatal === false)).toBe(
      true
    );
  }
);

test(
  'Sends spans from all three APIs with status, events and parentage',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'traces');
    await run(fixture);
    const { sessionId } = await marker(runId);
    const expected = ['parent', 'child', 'error', 'recorded'].map((name) => `observe-e2e.${name}`);
    const records = await poll(
      `four custom spans in ${sessionId}`,
      () => spans(sessionId),
      (items) => expected.every((name) => items.some((item) => item.name === name))
    );
    const [parent, child, error, recorded] = expected.map(
      (name) => records.find((item) => item.name === name)!
    );
    const trace = await eas<{ spans: Span[] }>('trace', parent.traceId);
    expect(trace.spans.map((item) => item.spanId)).toContain(child.spanId);
    expect(child.parentSpanId).toBe(parent.spanId);
    expect(error.parentSpanId).toBe(parent.spanId);
    expect(property(parent.attributes, 'run_id')?.value).toBe(runId);
    expect(property(recorded.attributes, 'run_id')?.value).toBe(runId);
    expect(parent.events.map((event) => event.name)).toContain('checkpoint');
    expect(error.statusCode.toLowerCase()).toBe('error');
    expect(error.statusMessage).toContain(runId);
    expect(recorded.durationMs).toBeGreaterThan(0);
  }
);

test(
  'Sends filtered HTTP spans and redacts sensitive URL values',
  {
    timeout: 180_000,
    skip:
      !networkUrl &&
      'Set OBSERVE_E2E_HTTP_URL to a fixture that serves /status/200 and /status/404',
  },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'network');
    await run(fixture);
    await device.home();
    const { sessionId } = await marker(runId);
    const host = new URL(networkUrl!).hostname;
    const read = async () => (await spans(sessionId)).filter((item) => item.http?.urlHost === host);
    const records = await poll(`HTTP 200 and 404 spans for ${runId}`, read, (items) =>
      [200, 404].every((code) => items.some((item) => item.http?.statusCode === code))
    );
    expect(records.some((span) => span.http?.method === 'HEAD')).toBe(false);
    for (const span of records) {
      expect(span.http?.urlFull).toContain('sig=REDACTED');
      expect(span.http?.urlFull).not.toContain(runId);
    }
    expect(records.find((item) => item.http?.statusCode === 404)?.statusCode.toLowerCase()).toBe(
      'error'
    );
  }
);

test(
  'Sends integration warnings and errors and observes a JS long task',
  { timeout: 270_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'integrations');
    await run(fixture);
    await fixture.device.home();
    const { sessionId } = await marker(runId);
    await poll(
      `Reanimated warning and JS long task in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        ['reanimated.warning', 'js.long_task'].every((name) => names(entries).includes(name))
    );
    await errorEntries(sessionId, runId, ['Observe Reanimated error']);
  }
);

test(
  'Sends an oversized image event with its query parameters removed',
  {
    timeout: 180_000,
    skip:
      !process.env.OBSERVE_E2E_IMAGE_URL &&
      'Set OBSERVE_E2E_IMAGE_URL to an oversized HTTPS image fixture',
  },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'image');
    await expect(fixture.screen.getByTestId('observe-e2e-status')).toHaveText('Image loaded', {
      timeout: 30_000,
    });
    await run(fixture);
    const { sessionId } = await marker(runId);
    const received = await poll(
      `oversized image in ${sessionId}`,
      () => events('expo-image.oversized', sessionId),
      (items) => items.length > 0
    );
    const url = new URL(process.env.OBSERVE_E2E_IMAGE_URL!);
    url.search = '';
    url.hash = '';
    expect(
      received.some(
        (item) =>
          property(item.properties, 'url')?.value === url.href &&
          property(item.properties, 'urlSanitized')?.value === 'true'
      )
    ).toBe(true);
  }
);

test(
  'Sends a render error caught by the root boundary',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'root-error');
    await run(fixture);
    const { sessionId } = await marker(runId);
    await fixture.screen.getByTestId('observe-e2e-root-error').tap();
    await expect(
      fixture.screen.getByText('Something went wrong. The error was recorded.')
    ).toBeVisible();
    await fixture.device.home();
    await errorEntries(sessionId, runId, ['Root render error']);
  }
);

test(
  'Suppresses automatic error reporting when disabled',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'errors-disabled');
    await run(fixture);
    const { sessionId } = await marker(runId);
    await errorEntries(sessionId, runId, ['Enabled control error']);
    await screen.getByTestId('observe-e2e-suppress-errors').tap();
    await expect(screen.getByTestId('observe-e2e-status')).toHaveText('Suppression checked');
    expect((await marker(runId, 'suppressed')).sessionId).toBe(sessionId);
    await delay(5000);
    const { entries, hasMoreLogEvents } = await session(sessionId);
    expect(hasMoreLogEvents).toBe(false);
    expect(
      entries.some((entry) =>
        property(entry.properties, 'message')?.value.includes(`Disabled error ${runId}`)
      )
    ).toBe(false);
  }
);

test(
  'Drops disabled events and sends new events once dispatch is re-enabled',
  { timeout: 180_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId } = await start(fixture, 'dispatch-disabled');
    await run(fixture);
    const matches = (entry: Awaited<ReturnType<typeof events>>[number]) =>
      property(entry.properties, 'run_id')?.value === runId;
    await fixture.screen.getByTestId('observe-e2e-resume').tap();
    const { sessionId } = await marker(runId);
    await poll(
      `event after re-enabling dispatch for ${runId}`,
      () => events('observe-e2e.resumed', sessionId),
      (items) => items.some(matches)
    );
    expect((await events('observe-e2e.paused', sessionId)).some(matches)).toBe(false);
  }
);

test(
  'Sends an Android native crash after relaunch',
  { platforms: ['android'], timeout: 270_000 },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId, open } = await start(fixture, 'native-crash');
    await run(fixture);
    const { sessionId } = await marker(runId);
    await fixture.screen.getByTestId('observe-e2e-fatal').tap();
    await expect(fixture.screen.getByTestId('observe-e2e-fatal')).not.toBeVisible();
    await open('restarted');
    await run(fixture);
    await poll(
      `native crash in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        entries.some((entry) =>
          property(entry.properties, 'message')?.value.includes(
            'Intentional crash for crash-reporting test'
          )
        )
    );
  }
);

test('Sends an uncaught fatal JS error', { timeout: 270_000 }, async ({ app, device, screen }) => {
  const fixture = { app, device, screen };
  const { runId, open } = await start(fixture, 'fatal-js');
  await run(fixture);
  const { sessionId } = await marker(runId);
  await fixture.screen.getByTestId('observe-e2e-fatal').tap();
  await expect(fixture.screen.getByTestId('observe-e2e-fatal')).not.toBeVisible();
  await open('restarted');
  await run(fixture);
  const [error] = await errorEntries(sessionId, runId, ['Fatal JS error']);
  const detail = await eas<{ type: string; event: { isFatal?: boolean } }>('event', error.id);
  expect(detail.event.isFatal).toBe(true);
});

test(
  'Sends an update download metric and attributes events to the loaded update',
  {
    timeout: 270_000,
    tags: ['ota', 'local-only'],
    skip: !updateId && 'Publish a fixture to the test channel and set OBSERVE_E2E_UPDATE_ID',
  },
  async ({ app, device, screen }) => {
    const fixture = { app, device, screen };
    const { runId, open } = await start(fixture, 'ota');
    await run(fixture);
    const { sessionId } = await marker(runId);
    await poll(
      'update download duration',
      () => session(sessionId),
      ({ entries }) => names(entries).includes('expo.updates.download_time')
    );
    await fixture.screen.getByTestId('observe-e2e-reload').tap();
    await expect(screen.getByText(`Currently running ${updateId}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await open('updated');
    await expect(fixture.screen.getByTestId('observe-e2e-update-id')).toHaveText(updateId!, {
      timeout: 30_000,
    });
    await run(fixture);
    expect((await marker(runId, 'updated')).appUpdateId).toBe(updateId);
  }
);
