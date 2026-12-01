import ExpoWebBrowser, { normalizeUrl, featureObjectToString } from '../ExpoWebBrowser.web';

describe(normalizeUrl, () => {
  it(`normalizes url`, async () => {
    expect(normalizeUrl(new URL('https://expo.io'))).toBe('expo.io/');
    expect(normalizeUrl(new URL('HTTP://localhost:8081/FOO/bar?a=b&b=a#123'))).toBe(
      'localhost:8081/foo/bar'
    );
    expect(normalizeUrl(new URL('exp://foobar:'))).toBe('null');
    expect(normalizeUrl(new URL('https://localhost:777//fooo//bser/'))).toBe(
      'localhost:777/fooo/bser/'
    );
  });
});

describe('featureObjectToString', () => {
  it(`converts object to string`, async () => {
    expect(
      featureObjectToString({
        foo: 'bar',
        // Test that empty strings are omitted
        invalid: '',
        // Test that booleans are converted to yes/no strings
        enabled: true,
        disabled: false,
        // Test that string booleans are left alone
        gotMilk: 'yes',
      })
    ).toBe('foo=bar,enabled=yes,disabled=no,gotMilk=yes');
  });
});

describe('openBrowserAsync', () => {
  const originalOpen = window.open;

  afterEach(() => {
    window.open = originalOpen;
  });

  it(`returns opened and focuses the window when the popup opens`, async () => {
    const focus = jest.fn();
    window.open = jest.fn(() => ({ closed: false, focus }) as unknown as Window);
    await expect(ExpoWebBrowser.openBrowserAsync('https://expo.dev')).resolves.toEqual({
      type: 'opened',
    });
    expect(window.open).toHaveBeenCalledWith('https://expo.dev', '_blank', expect.any(String));
    expect(focus).toHaveBeenCalled();
  });

  it(`throws ERR_WEB_BROWSER_BLOCKED when the popup is blocked`, async () => {
    window.open = jest.fn(() => null);
    await expect(ExpoWebBrowser.openBrowserAsync('https://expo.dev')).rejects.toMatchObject({
      code: 'ERR_WEB_BROWSER_BLOCKED',
    });
  });

  it(`throws ERR_WEB_BROWSER_BLOCKED when the popup is closed right away`, async () => {
    window.open = jest.fn(() => ({ closed: true, focus: jest.fn() }) as unknown as Window);
    await expect(ExpoWebBrowser.openBrowserAsync('https://expo.dev')).rejects.toMatchObject({
      code: 'ERR_WEB_BROWSER_BLOCKED',
    });
  });
});
