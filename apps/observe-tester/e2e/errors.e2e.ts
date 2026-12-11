import { expect } from 'e2e';
import { setTimeout as delay } from 'node:timers/promises';

import {
  eas,
  errorEntries,
  errorOccurrences,
  events,
  hasMessage,
  marker,
  names,
  poll,
  property,
  session,
  type Entry,
} from './eas-observe';
import { test } from './fixtures';

// Hermes writes the messages of the errors that the "TypeError" and "RangeError" buttons cause.
const typeErrorMessage = "Cannot read property 'metrics' of undefined";
const rangeErrorMessage = 'invalid array length';
// The EAS CLI flag error, or the GraphQL error of an API without the field. The CLI can escape the
// quotes.
const attributeFiltersUnsupported =
  /nonexistent flag: --attribute\b|Field \W*attributeFilters\W* is not defined by type \W*AppObserveErrorOccurrencesFilter\b/i;

test(
  'Sends reported errors, global handler errors and render boundary errors',
  { timeout: 180_000 },
  async ({ device, run, screen, tap }) => {
    await run.open('debug');
    await tap('js-error-type');
    await tap('report-error-caught');
    await tap('report-error-non-error');
    await tap('render-error-error-object');
    await screen.scrollUntilVisible(screen.getByTestId('render-error-recovered'));
    await device.home();
    const { sessionId } = await marker(run.id);
    const entries = await errorEntries(sessionId, [
      typeErrorMessage,
      'Failed to sync cart: request timed out',
      'unexpected string rejection',
      'Intentional render error from observe-tester (error-object)',
    ]);
    expect(names(entries)).toEqual(['TypeError', 'Error', 'exception', 'Error']);
    const details = await Promise.all(
      entries.map(({ id }) => eas<{ type: string; event: { isFatal?: boolean } }>('event', id))
    );
    expect(details.every(({ type, event }) => type === 'error' && event.isFatal === false)).toBe(
      true
    );
  }
);

test(
  'Filters reported errors by their attributes',
  { timeout: 270_000 },
  async ({ device, run, tap }) => {
    await run.open('debug');
    await tap('report-error-attributes');
    await device.home();
    const { sessionId } = await marker(run.id);
    const [entry] = await errorEntries(sessionId, ['Failed to load order: request was rejected']);
    const {
      event: { fingerprint },
    } = await eas<{ event: { fingerprint: string | null } }>('event', entry.id);
    if (!fingerprint) throw new Error(`Error ${entry.id} has no fingerprint`);
    let matching;
    try {
      matching = await poll(
        `error with e2e.run_id ${run.id}`,
        () => errorOccurrences(fingerprint, `e2e.run_id=${run.id}`),
        (result) => result.length > 0
      );
    } catch (error) {
      test.skip(
        error instanceof Error && attributeFiltersUnsupported.test(error.message),
        'The EAS CLI or API does not support error attribute filters yet'
      );
      throw error;
    }
    expect(matching.map(({ id }) => id)).toEqual([entry.id]);
    expect(
      ['e2e.run_id', 'api.operation'].map((key) => property(matching[0].properties, key)?.value)
    ).toEqual([run.id, 'loadOrder']);
    expect(await errorOccurrences(fingerprint, `e2e.run_id=${run.id}-other`)).toEqual([]);
  }
);

test(
  'Sends a render error caught by the root boundary',
  { timeout: 180_000 },
  async ({ device, run, screen, tap }) => {
    await run.open('debug');
    await tap('render-error-root');
    await expect(screen.getByText('Something went wrong. The error was recorded.')).toBeVisible();
    await device.home();
    const { sessionId } = await marker(run.id);
    await errorEntries(sessionId, ['Intentional render error from observe-tester (error-object)']);
  }
);

test(
  'Suppresses automatic error reporting when disabled',
  { timeout: 180_000 },
  async ({ device, run, tap }) => {
    await run.open('debug');
    await tap('js-error-type');
    await run.open('debug', { phase: 'suppressed', config: 'errors-disabled' });
    await tap('js-error-range');
    await device.home();
    const { sessionId } = await marker(run.id);
    expect((await marker(run.id, 'suppressed')).sessionId).toBe(sessionId);
    const [enabled] = await errorEntries(sessionId, [typeErrorMessage]);
    expect(enabled.name).toBe('TypeError');
    await delay(5000);
    const { entries, hasMoreLogEvents } = await session(sessionId);
    expect(hasMoreLogEvents).toBe(false);
    expect(
      entries.some((entry) => entry.name === 'RangeError' || hasMessage(entry, rangeErrorMessage))
    ).toBe(false);
  }
);

test(
  'Sends errors and feedback when ordinary events are sampled out',
  { timeout: 270_000 },
  async ({ device, run, tap }) => {
    await run.open('debug');
    // The app drops the marker of a phase that is sampled out.
    const { sessionId } = await marker(run.id);
    await run.open('debug', { phase: 'sampled', config: 'sampled' });
    await tap('log-event-info');
    await tap('report-error-caught');
    await run.open('examples/feedback', { phase: 'sampled', config: 'sampled' });
    await tap('feedback-star-4');
    await device.home();
    await errorEntries(sessionId, ['Failed to sync cart: request timed out']);
    const isFeedback = (entry: Entry) => entry.name === 'expo.feedback';
    const { entries } = await poll(
      `feedback in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) => entries.some(isFeedback)
    );
    const { properties } = entries.find(isFeedback)!;
    expect(
      ['id', 'rating', 'scale.min', 'scale.max'].map(
        (key) => property(properties, `expo.feedback.${key}`)?.value
      )
    ).toEqual(['order-rating', '4', '1', '5']);
    expect(property(properties, 'order_id')?.value).toBe('order_1042');
    expect(await events('debug.info_button_pressed', sessionId)).toEqual([]);
  }
);
