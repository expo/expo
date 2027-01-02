import type ExpoWebBrowserModule from '../ExpoWebBrowser.web';

const AUTH_URL = 'https://auth.example/authorize';
const REDIRECT_URL = 'https://app.example/redirect';

let ExpoWebBrowser: typeof ExpoWebBrowserModule;
let popups: { closed: boolean; close: () => void; focus: () => void }[];

function track<T>(promise: Promise<T>) {
  const box: { result?: T; error?: unknown } = {};
  promise.then(
    (result) => (box.result = result),
    (error) => (box.error = error)
  );
  return box;
}

// Calls the newest message listener the same way as `maybeCompleteAuthSession` in the popup.
function postFromPopup(url: string, state: string) {
  const messageListeners = jest
    .mocked(window.addEventListener)
    .mock.calls.filter(([type]) => type === 'message');
  const listener = messageListeners.at(-1)![1] as (event: Partial<MessageEvent>) => void;
  listener({ isTrusted: true, origin: window.location.origin, data: { url, expoSender: state } });
}

(typeof window === 'undefined' ? describe.skip : describe)('in a browser', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetModules();
    window.localStorage.clear();
    popups = [];
    jest.spyOn(window, 'open').mockImplementation(() => {
      const popup = {
        closed: false,
        close() {
          popup.closed = true;
        },
        focus() {},
      };
      popups.push(popup);
      return popup as unknown as Window;
    });
    jest.spyOn(window, 'addEventListener');
    ExpoWebBrowser = require('../ExpoWebBrowser.web').default;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('settles the session with dismiss when dismissAuthSession is called', async () => {
    const session = track(
      ExpoWebBrowser.openAuthSessionAsync(`${AUTH_URL}?state=one`, REDIRECT_URL)
    );
    await jest.advanceTimersByTimeAsync(0);

    ExpoWebBrowser.dismissAuthSession();
    await jest.advanceTimersByTimeAsync(2000);

    expect(popups[0]!.closed).toBe(true);
    expect(session.result).toEqual({ type: 'dismiss' });
  });

  it('rejects a second session while the first popup is open', async () => {
    const first = track(ExpoWebBrowser.openAuthSessionAsync(`${AUTH_URL}?state=one`, REDIRECT_URL));
    const second = track(
      ExpoWebBrowser.openAuthSessionAsync(`${AUTH_URL}?state=two`, REDIRECT_URL)
    );
    await jest.advanceTimersByTimeAsync(0);

    expect(second.error).toMatchObject({ code: 'ERR_WEB_BROWSER_ALREADY_OPEN' });

    postFromPopup(`${REDIRECT_URL}?state=one&code=1`, 'one');
    await jest.advanceTimersByTimeAsync(2000);

    expect(first.result).toEqual({ type: 'success', url: `${REDIRECT_URL}?state=one&code=1` });
    expect(popups).toHaveLength(1);
    expect(popups[0]!.closed).toBe(true);

    const third = track(
      ExpoWebBrowser.openAuthSessionAsync(`${AUTH_URL}?state=three`, REDIRECT_URL)
    );
    await jest.advanceTimersByTimeAsync(0);
    postFromPopup(`${REDIRECT_URL}?state=three&code=3`, 'three');
    await jest.advanceTimersByTimeAsync(0);

    expect(third.result).toEqual({ type: 'success', url: `${REDIRECT_URL}?state=three&code=3` });
  });
});
