import { AppState, Linking } from 'react-native';

import ExpoWebBrowser from '../ExpoWebBrowser';
import { openAuthSessionAsync, WebBrowserResultType } from '../WebBrowser';

jest.mock('expo', () => ({ UnavailabilityError: Error }));

jest.mock('../ExpoWebBrowser', () => ({ openBrowserAsync: jest.fn() }));

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { currentState: 'active', addEventListener: jest.fn() },
  Linking: { addEventListener: jest.fn() },
  processColor: (value: unknown) => value,
}));

const startUrl = 'https://auth.example/start';
const returnUrl = 'example://callback';
const appStateListeners = new Set<(state: string) => void>();
const urlListeners = new Set<(event: { url: string }) => void>();

function addListener<T>(listeners: Set<T>, listener: T) {
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) };
}

function emitAppState(state: string) {
  appStateListeners.forEach((listener) => listener(state));
}

function emitUrl(url: string) {
  urlListeners.forEach((listener) => listener({ url }));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(AppState.addEventListener)
    .mockImplementation((_, listener) => addListener(appStateListeners, listener) as any);
  jest
    .mocked(Linking.addEventListener)
    .mockImplementation((_, listener) => addListener(urlListeners, listener) as any);
  jest.mocked(ExpoWebBrowser.openBrowserAsync).mockResolvedValue({
    type: WebBrowserResultType.OPENED,
  });
});

it('starts a new session right after a redirect completes the previous one', async () => {
  const first = openAuthSessionAsync(startUrl, returnUrl);
  await new Promise<void>((resolve) => setImmediate(resolve));
  emitAppState('background');
  // Android delivers the redirect intent before the activity resumes.
  emitUrl(`${returnUrl}?code=1`);
  await expect(first).resolves.toEqual({ type: 'success', url: `${returnUrl}?code=1` });

  let secondResult: unknown;
  const second = openAuthSessionAsync(startUrl, returnUrl).then((result) => {
    secondResult = result;
    return result;
  });
  emitAppState('active');
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(secondResult).toBeUndefined();

  emitAppState('background');
  emitUrl(`${returnUrl}?code=2`);
  await expect(second).resolves.toEqual({ type: 'success', url: `${returnUrl}?code=2` });
  expect(appStateListeners.size).toBe(0);
  expect(urlListeners.size).toBe(0);
});

it('dismisses the session when the app returns without a redirect', async () => {
  const session = openAuthSessionAsync(startUrl, returnUrl);
  await new Promise<void>((resolve) => setImmediate(resolve));
  emitAppState('background');
  emitAppState('active');
  await expect(session).resolves.toEqual({ type: WebBrowserResultType.DISMISS });
  expect(appStateListeners.size).toBe(0);
  expect(urlListeners.size).toBe(0);
});
