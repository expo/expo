import { expect } from 'e2e';

import { fixtureHost } from '../utils/fixtureHost';
import { eas, marker, poll, property, spans, type Span } from './eas-observe';
import { test } from './fixtures';

test(
  'Sends spans from all three APIs with status, events and parentage',
  { timeout: 180_000 },
  async ({ device, run, screen, tap }) => {
    await run.open('examples/traces');
    await tap('traces-checkout');
    await tap('traces-failing-child');
    await tap('traces-recorded');
    // The screen lists each flow below the buttons when the flow ends.
    for (const name of ['checkout', 'import-contacts', 'busy-loop']) {
      await screen.scrollUntilVisible(screen.getByTestId(`traces-ended-${name}`));
    }
    await device.home();
    const { sessionId } = await marker(run.id);
    const expected = ['checkout', 'payment', 'import-contacts', 'parse-contacts', 'busy-loop'];
    const records = await poll(
      `five custom spans in ${sessionId}`,
      () => spans(sessionId),
      (items) => expected.every((name) => items.some((item) => item.name === name))
    );
    const [checkout, payment, parent, failed, recorded] = expected.map(
      (name) => records.find((item) => item.name === name)!
    );
    const trace = await eas<{ spans: Span[] }>('trace', checkout.traceId);
    expect(trace.spans.map((item) => item.spanId)).toContain(payment.spanId);
    expect(payment.parentSpanId).toBe(checkout.spanId);
    expect(failed.parentSpanId).toBe(parent.spanId);
    expect(Number(property(checkout.attributes, 'cart.items')?.value)).toBe(3);
    expect(Number(property(recorded.attributes, 'iterations')?.value)).toBe(2_000_000);
    expect(checkout.events.map((event) => event.name)).toContain('cart-validated');
    expect(failed.statusCode.toLowerCase()).toBe('error');
    expect(failed.statusMessage).toContain('contacts file is malformed');
    expect(recorded.durationMs).toBeGreaterThan(0);
  }
);

test(
  'Sends filtered HTTP spans and redacts sensitive URL values',
  { timeout: 180_000 },
  async ({ device, run, screen, tap }) => {
    await run.open('examples/traces', { config: 'network-filter' });
    for (const [testId, status] of [
      ['traces-get-200', 'GET 200: HTTP 200'],
      ['traces-get-404', 'GET 404: HTTP 404'],
      ['traces-head-200', 'HEAD 200: HTTP 200'],
    ]) {
      await tap(testId);
      await expect(screen.getByTestId('traces-network-status')).toHaveText(status, {
        timeout: 15_000,
      });
    }
    await device.home();
    const { sessionId } = await marker(run.id);
    const read = async () =>
      (await spans(sessionId)).filter((item) => item.http?.urlHost === fixtureHost);
    const records = await poll(`HTTP 200 and 404 spans in ${sessionId}`, read, (items) =>
      [200, 404].every((code) => items.some((item) => item.http?.statusCode === code))
    );
    expect(records.some((span) => span.http?.method === 'HEAD')).toBe(false);
    for (const span of records) {
      expect(span.http?.urlFull).toContain('sig=REDACTED');
      expect(span.http?.urlFull).not.toContain('deadbeef');
    }
    expect(records.find((item) => item.http?.statusCode === 404)?.statusCode.toLowerCase()).toBe(
      'error'
    );
  }
);
