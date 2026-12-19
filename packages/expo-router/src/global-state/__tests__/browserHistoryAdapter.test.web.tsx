/** @jest-environment node */
import { reset, window as stubWindow } from '../../fork/__stubs__/window';
import { createBrowserHistoryAdapter } from '../browserHistoryAdapter';

const originalDescriptors: Record<string, PropertyDescriptor | undefined> = {};

beforeEach(() => {
  reset();
  // Save original descriptors and override globals with the stub
  for (const key of Object.keys(stubWindow) as (keyof typeof stubWindow)[]) {
    originalDescriptors[key] = Object.getOwnPropertyDescriptor(global, key);
    Object.defineProperty(global, key, {
      get: () => stubWindow[key],
      configurable: true,
    });
  }
});

afterEach(() => {
  // Restore original globals to avoid corrupting jsdom
  for (const key of Object.keys(stubWindow) as (keyof typeof stubWindow)[]) {
    const original = originalDescriptors[key];
    if (original) {
      Object.defineProperty(global, key, original);
    } else {
      delete (global as any)[key];
    }
  }
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('runs commands in order and does not report its own traversal', async () => {
  const adapter = createBrowserHistoryAdapter();
  const listener = jest.fn();
  adapter.listen(listener);

  adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a' });
  adapter.apply({ type: 'browser-history', op: 'push', entryId: 'b', path: '/b' });
  adapter.apply({ type: 'browser-history', op: 'push', entryId: 'c', path: '/c' });
  adapter.apply({ type: 'browser-history', op: 'go', delta: -2 });
  adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a?x=1' });
  await settle();

  expect(stubWindow.history.state).toEqual({ id: 'a' });
  expect(stubWindow.location.pathname + stubWindow.location.search).toBe('/a?x=1');
  expect(listener).not.toHaveBeenCalled();
});

test('reports browser-originated changes with the stored id', async () => {
  const adapter = createBrowserHistoryAdapter();
  const listener = jest.fn();
  adapter.listen(listener);
  adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a' });
  adapter.apply({ type: 'browser-history', op: 'push', entryId: 'b', path: '/b?q=1#hash' });
  await settle();

  stubWindow.history.back();
  await settle();

  expect(listener).toHaveBeenCalledWith({ id: 'a', path: '/a' });

  stubWindow.history.forward();
  await settle();

  expect(listener).toHaveBeenLastCalledWith({ id: 'b', path: '/b?q=1#hash' });
});

test('reports a null id for an entry the browser created', async () => {
  const adapter = createBrowserHistoryAdapter();
  const listener = jest.fn();
  adapter.listen(listener);
  adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a' });
  await settle();

  stubWindow.history.pushState(null, '', '/a#section');
  stubWindow.history.back();
  await settle();
  stubWindow.history.forward();
  await settle();

  expect(listener).toHaveBeenLastCalledWith({ id: null, path: '/a#section' });
});

test('turns a repeated push for the current entry into a replace', async () => {
  const adapter = createBrowserHistoryAdapter();
  adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a' });
  adapter.apply({ type: 'browser-history', op: 'push', entryId: 'b', path: '/b' });
  adapter.apply({ type: 'browser-history', op: 'push', entryId: 'b', path: '/b?again=1' });
  await settle();

  expect(stubWindow.location.pathname + stubWindow.location.search).toBe('/b?again=1');
  stubWindow.history.back();
  await settle();
  expect(stubWindow.history.state).toEqual({ id: 'a' });
});

test('keeps the redirect entry current until the external replacement commits', async () => {
  const adapter = createBrowserHistoryAdapter();
  adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'before', path: '/before' });
  adapter.apply({ type: 'browser-history', op: 'push', entryId: 'gate', path: '/gate' });
  await settle();

  const location = Object.assign(new URL(stubWindow.location.href), {
    replace(href: string) {
      setTimeout(() => stubWindow.history.replaceState(null, '', href), 0);
    },
  });
  const locationGetter = jest.spyOn(stubWindow, 'location', 'get').mockReturnValue(location);
  try {
    adapter.apply({ op: 'replace-location', href: 'https://other.example/help' });
    adapter.apply({ type: 'browser-history', op: 'push', entryId: 'details', path: '/details' });
    await settle();
  } finally {
    locationGetter.mockRestore();
  }

  expect(stubWindow.location.href).toBe('https://other.example/help');
  stubWindow.history.back();
  await settle();
  expect(stubWindow.location.pathname).toBe('/before');
});

test('keeps a queued replacement on the target entry when popstate arrives after 100ms', async () => {
  jest.useFakeTimers();
  const originalGo = stubWindow.history.go.bind(stubWindow.history);
  const goSpy = jest.spyOn(stubWindow.history, 'go').mockImplementation((delta: number) => {
    // Simulate a busy browser performing the traversal 300ms after history.go().
    setTimeout(() => originalGo(delta), 300);
  });

  try {
    const adapter = createBrowserHistoryAdapter();
    adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a' });
    adapter.apply({ type: 'browser-history', op: 'push', entryId: 'b', path: '/b' });
    adapter.apply({ type: 'browser-history', op: 'push', entryId: 'c', path: '/c' });
    await jest.advanceTimersByTimeAsync(0);
    expect(stubWindow.location.pathname).toBe('/c');

    adapter.apply({ type: 'browser-history', op: 'go', delta: -2 });
    adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/dismissed' });

    // The queued replacement must not run on entry C while the traversal is still pending.
    await jest.advanceTimersByTimeAsync(100);
    expect(stubWindow.location.pathname).toBe('/c');

    await jest.advanceTimersByTimeAsync(250);
    expect(stubWindow.location.pathname).toBe('/dismissed');
    expect(stubWindow.history.state).toEqual({ id: 'a' });

    goSpy.mockRestore();
    stubWindow.history.forward();
    await jest.advanceTimersByTimeAsync(0);
    expect(stubWindow.location.pathname).toBe('/b');
    stubWindow.history.forward();
    await jest.advanceTimersByTimeAsync(0);
    expect(stubWindow.location.pathname).toBe('/c');
  } finally {
    goSpy.mockRestore();
    jest.useRealTimers();
  }
});

test('resolves a history.go() that cannot navigate after the 1s fallback', async () => {
  jest.useFakeTimers();
  try {
    const adapter = createBrowserHistoryAdapter();
    adapter.apply({ type: 'browser-history', op: 'replace', entryId: 'a', path: '/a' });
    await jest.advanceTimersByTimeAsync(0);

    adapter.apply({ type: 'browser-history', op: 'go', delta: -1 });
    adapter.apply({ type: 'browser-history', op: 'push', entryId: 'b', path: '/b' });

    await jest.advanceTimersByTimeAsync(999);
    expect(stubWindow.location.pathname).toBe('/a');

    await jest.advanceTimersByTimeAsync(1);
    expect(stubWindow.location.pathname).toBe('/b');
  } finally {
    jest.useRealTimers();
  }
});
