import { expect } from 'e2e';
import { setTimeout as delay } from 'node:timers/promises';

import { events, marker, poll, session, type Entry } from './eas-observe';
import { test } from './fixtures';

const reactNavigation = process.env.OBSERVE_E2E_NAVIGATION === 'react-navigation';
const routerOnly = {
  timeout: 270_000,
  skip: reactNavigation && 'The installed build uses standalone React Navigation',
};

function routeParams(entry: Entry) {
  const params = entry.customParams?.routeParams;
  return typeof params === 'string' ? JSON.parse(params) : params;
}

// The route that the "Filtered params" button of the nested stack opens.
function isFiltered(entry: Entry, name: string) {
  return (
    entry.name === `expo.navigation.${name}` &&
    !!entry.routeName?.endsWith('/examples/nested-stack/[userId]/[accountId]')
  );
}

test(
  'Sends Router timings and hides filtered route parameters and resolved URLs',
  routerOnly,
  async ({ device, run, screen, tap }) => {
    await run.open('examples/nested-stack');
    await tap('nested-stack-filtered-params');
    await expect(screen.getByTestId('filtered-params-screen')).toBeVisible();
    // Observe drops the two-second TBT window if navigation or backgrounding interrupts it.
    await delay(2200);
    await device.back();
    await tap('nested-stack-nested');
    await tap('nested-open-modal');
    await tap('nested-modal-close');
    await expect(screen.getByTestId('nested-open-modal')).toBeVisible();
    await run.open('redirect');
    await expect(screen.getByTestId('metrics-mark-interactive')).toBeVisible();
    await device.home();
    const { sessionId } = await marker(run.id);
    const timings = ['cold_ttr', 'tti', 'tbt'];
    const { entries } = await poll(
      `Router timings, warm return and modal navigation in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        timings.every((name) => entries.some((entry) => isFiltered(entry, name))) &&
        entries.some(
          (entry) =>
            entry.name === 'expo.navigation.warm_ttr' &&
            entry.routeName?.endsWith('/examples/nested-stack')
        ) &&
        entries.some(
          (entry) =>
            entry.name === 'expo.navigation.tti' && entry.routeName?.endsWith('/nested/modal')
        )
    );
    for (const name of timings) {
      const entry = entries.find((item) => isFiltered(item, name))!;
      expect(entry.customParams?.urlHidden).toBe(true);
      expect(entry.customParams?.url ?? null).toBeNull();
      expect(routeParams(entry)).toEqual({ userId: '42', tab: 'posts' });
    }
    expect(entries.find((entry) => isFiltered(entry, 'tbt'))!.value).toBeGreaterThan(0);
  }
);

test(
  'Drops an ignored event and metric while collecting other navigation data',
  routerOnly,
  async ({ device, run, screen, tap }) => {
    await run.open('debug', { config: 'ignored' });
    await tap('log-event-info');
    await tap('log-event-warn');
    await run.open('examples/nested-stack', { config: 'ignored' });
    await tap('nested-stack-filtered-params');
    await expect(screen.getByTestId('filtered-params-screen')).toBeVisible();
    await device.home();
    const { sessionId } = await marker(run.id);
    await poll(
      `event and navigation metric that are not ignored in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        entries.some((entry) => entry.name === 'debug.warn_button_pressed') &&
        entries.some((entry) => isFiltered(entry, 'cold_ttr'))
    );
    await delay(5000);
    const { entries, hasMoreMetricEvents } = await session(sessionId);
    expect(hasMoreMetricEvents).toBe(false);
    expect(entries.some((entry) => isFiltered(entry, 'tti'))).toBe(false);
    expect(await events('debug.info_button_pressed', sessionId)).toEqual([]);
  }
);

test(
  'Sends standalone React Navigation metrics',
  {
    timeout: 180_000,
    tags: ['local-only'],
    skip: !reactNavigation && 'Build with OBSERVE_E2E_NAVIGATION=react-navigation',
  },
  async ({ device, run, screen, tap }) => {
    await run.open('e2e/react-navigation');
    await tap('react-navigation-open');
    await expect(screen.getByTestId('react-navigation-destination')).toBeVisible();
    await device.home();
    const { sessionId } = await marker(run.id);
    const isDestination = (entry: Entry) =>
      entry.name === 'expo.navigation.tti' && !!entry.routeName?.includes('ObserveE2EDestination');
    const { entries } = await poll(
      `React Navigation TTI in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) => entries.some(isDestination)
    );
    const entry = entries.find(isDestination)!;
    expect(routeParams(entry)).toEqual({ tab: 'posts' });
    expect(entry.customParams?.urlHidden).toBe(true);
  }
);
