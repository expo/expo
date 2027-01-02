import * as Linking from '../Linking';

describe(Linking.addEventListener, () => {
  it(`returns the expected subscription`, () => {
    const subscription = Linking.addEventListener('url', jest.fn());
    // NOTE(EvanBacon): This test ensures that the web and native implementations return the same subscription.
    subscription.remove();
  });
});

// `createURL` returns an empty string when `window` is not defined.
const describeBrowser = typeof window === 'undefined' ? describe.skip : describe;

describeBrowser('url events', () => {
  const subscriptions: { remove(): void }[] = [];

  function subscribe() {
    const listener = jest.fn();
    subscriptions.push(Linking.addEventListener('url', listener));
    return listener;
  }

  function postMessage() {
    const event = new MessageEvent('message', { data: 'hello' });
    window.dispatchEvent(event);
    return event;
  }

  afterEach(() => {
    subscriptions.splice(0).forEach((subscription) => subscription.remove());
    window.history.replaceState(null, '', '/');
  });

  it(`ignores messages when the URL is unchanged`, () => {
    const listener = subscribe();
    postMessage();
    postMessage();
    expect(listener).not.toHaveBeenCalled();
  });

  it(`emits a changed URL once`, () => {
    const listener = subscribe();
    window.history.pushState(null, '', '/changed');
    const nativeEvent = postMessage();
    postMessage();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ url: window.location.href, nativeEvent });
  });

  it(`tracks the URL separately for each listener`, () => {
    const first = subscribe();
    window.history.pushState(null, '', '/changed');
    const second = subscribe();
    postMessage();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });
});

describeBrowser(Linking.createURL, () => {
  it(`returns query params that parse back to the same values`, () => {
    const url = Linking.createURL('some/path', { queryParams: { q: 'a b&c' } });
    expect(Linking.parse(url).queryParams).toEqual({ q: 'a b&c' });
  });
});
