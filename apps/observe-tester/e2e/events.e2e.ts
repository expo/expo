import { expect } from 'e2e';

import e2eNames from '../utils/e2eNames.json';
import { events, marker, poll, property } from './eas-observe';
import { test } from './fixtures';

test(
  'Sends typed events, severity and global attributes',
  { timeout: 180_000 },
  async ({ device, run, tap }) => {
    await run.open('debug');
    await tap('global-attributes-preset-0');
    await tap('log-event-debug');
    await tap('global-attributes-clear');
    await tap('log-event-info');
    await device.home();
    const { sessionId, environment } = await marker(run.id);
    expect(environment).toBe(e2eNames.environment);
    const [typed, cleared] = await Promise.all(
      ['debug', 'info'].map(
        async (severity) =>
          (
            await poll(
              `${severity} event in ${sessionId}`,
              () => events(`debug.${severity}_button_pressed`, sessionId),
              (items) => items.length > 0
            )
          )[0]
      )
    );
    expect(typed.severityText?.toLowerCase()).toBe('debug');
    expect(property(typed.properties, 'lookups')).toEqual({
      key: 'lookups',
      type: 'NUMBER',
      value: '42',
    });
    expect(property(typed.properties, 'hit')).toEqual({
      key: 'hit',
      type: 'BOOLEAN',
      value: 'false',
    });
    expect(property(typed.properties, 'subscription_tier')?.value).toBe('pro');
    expect(property(cleared.properties, 'subscription_tier')).toBeUndefined();
  }
);

test(
  'Sends every event in a 120-event burst',
  { timeout: 180_000 },
  async ({ device, run, tap }) => {
    await run.open('examples/event-flood');
    await tap('event-flood-120');
    await device.home();
    const { sessionId } = await marker(run.id);
    const records = await poll(
      `all 120 burst events in ${sessionId}`,
      () => events('stress.driver_event', sessionId),
      (items) => items.length >= 120
    );
    expect(
      records
        .map((event) => Number(property(event.properties, 'index')?.value))
        .sort((a, b) => a - b)
    ).toEqual(Array.from({ length: 120 }, (_, index) => index));
  }
);
