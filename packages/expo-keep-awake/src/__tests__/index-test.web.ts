import { activateKeepAwakeAsync, deactivateKeepAwake } from '../index';

type FakeSentinel = { released: boolean; onrelease: null; type: 'screen'; release(): void };

// Each wake lock request stays pending until the test grants it.
let pendingRequests: ((sentinel: FakeSentinel) => void)[] = [];

function grantNextRequest(): FakeSentinel {
  const sentinel: FakeSentinel = {
    released: false,
    onrelease: null,
    type: 'screen',
    release() {
      this.released = true;
    },
  };
  pendingRequests.shift()!(sentinel);
  return sentinel;
}

// Without a DOM, the web module does nothing.
(typeof window === 'undefined' ? describe.skip : describe)('in a browser', () => {
  beforeEach(() => {
    pendingRequests = [];
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: () => new Promise((resolve) => pendingRequests.push(resolve)),
      },
    });
  });

  afterEach(() => {
    delete (navigator as any).wakeLock;
  });

  it('releases a wake lock that the browser grants after deactivation', async () => {
    const activation = activateKeepAwakeAsync('unmounted early');
    await expect(deactivateKeepAwake('unmounted early')).resolves.toBeUndefined();

    const sentinel = grantNextRequest();
    await activation;

    expect(sentinel.released).toBe(true);
  });

  it('keeps one wake lock per tag when the tag is activated again before the grant', async () => {
    // React StrictMode runs an effect, its cleanup and the effect again with the same `useId` tag.
    const firstActivation = activateKeepAwakeAsync('strict mode');
    await deactivateKeepAwake('strict mode');
    const secondActivation = activateKeepAwakeAsync('strict mode');

    const first = grantNextRequest();
    const second = grantNextRequest();
    await Promise.all([firstActivation, secondActivation]);
    expect(first.released).toBe(true);
    expect(second.released).toBe(false);

    await deactivateKeepAwake('strict mode');
    expect(second.released).toBe(true);
  });

  it('keeps the held wake lock when an active tag is activated again', async () => {
    const firstActivation = activateKeepAwakeAsync('active');
    const first = grantNextRequest();
    await firstActivation;
    const secondActivation = activateKeepAwakeAsync('active');
    const second = grantNextRequest();
    await secondActivation;
    expect(first.released).toBe(false);
    expect(second.released).toBe(true);

    await deactivateKeepAwake('active');
    expect(first.released).toBe(true);
  });

  it('rejects deactivation of a tag that was never activated', async () => {
    await expect(deactivateKeepAwake('unknown')).rejects.toMatchObject({
      code: 'ERR_KEEP_AWAKE_TAG_INVALID',
    });
  });
});
