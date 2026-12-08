import type { ExpoConfig } from '@expo/config';

import {
  createCorsMiddleware,
  createWebSocketOriginValidator,
  _isLocalHostname,
} from '../CorsMiddleware';
import type { ServerNext, ServerRequest, ServerResponse } from '../server.types';

describe(createCorsMiddleware, () => {
  const config: ExpoConfig = { name: 'test', slug: 'test' };
  const middleware = createCorsMiddleware(config);
  const asRequest = (req: Partial<ServerRequest>) => req as ServerRequest;

  let resHeaders: Record<string, string> = {};
  let res: ServerResponse;
  let next: jest.Mock<ServerNext>;

  beforeEach(() => {
    resHeaders = {};
    res = {
      setHeader: (key: string, value: string) => {
        resHeaders[key] = value;
      },
    } as unknown as ServerResponse;
    next = jest.fn();
    jest.resetAllMocks();
  });

  it('should pass through requests without origin', () => {
    middleware(asRequest({ url: 'http://example.com:8081/', headers: {} }), res, next);
    expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it('should allow CORS from "devtools"', () => {
    const origin = 'http://devtools/';
    middleware(asRequest({ url: 'http://devtools:8082/', headers: { origin } }), res, next);
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(origin);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it('should skip CORS headers from "localhost"', () => {
    const origin = 'http://localhost:8082/';
    middleware(asRequest({ url: 'http://localhost:8082/', headers: { origin } }), res, next);
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(undefined);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it('should allow requests from origin same as host', () => {
    const host = '192.168.1.1:8081';
    const origin = 'http://192.168.1.1:8081/';
    middleware(
      asRequest({ url: 'http://192.168.1.1:8081/', headers: { host, origin } }),
      res,
      next
    );
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it('should allow requests from origin same as the forwarded host', () => {
    const origin = 'https://proxy.test';
    middleware(
      asRequest({
        url: 'http://localhost:8081/',
        headers: {
          host: 'localhost:8081',
          origin,
          forwarded: 'host=proxy.test;proto=https',
        },
      }),
      res,
      next
    );
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
    // The dev server is the origin here, so it doesn't widen CORS beyond the browser's default.
    expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('should reject requests from an origin other than the forwarded host', () => {
    middleware(
      asRequest({
        url: 'http://localhost:8081/',
        headers: {
          host: 'localhost:8081',
          origin: 'https://evil.test',
          forwarded: 'host=proxy.test;proto=https',
        },
      }),
      res,
      next
    );
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('should allow CORS from devtools://devtools', () => {
    const origin = 'devtools://devtools';
    middleware(asRequest({ url: 'http://localhost:8081/', headers: { origin } }), res, next);
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(origin);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it(`should allow CORS from expo-router's origin`, () => {
    const origin = 'https://example.org';
    const middleware = createCorsMiddleware({ ...config, extra: { router: { origin } } });
    middleware(asRequest({ url: 'http://localhost:8081/', headers: { origin } }), res, next);
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(origin);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it(`should allow CORS from expo-router's headOrigin`, () => {
    const headOrigin = 'https://example.org';
    const middleware = createCorsMiddleware({ ...config, extra: { router: { headOrigin } } });
    middleware(
      asRequest({ url: 'http://localhost:8081/', headers: { origin: headOrigin } }),
      res,
      next
    );
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(headOrigin);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it(`should allow CORS from expo-router's origin to a full URL request`, () => {
    // Though browsers don't send the full URL in the Origin header, we should support it
    const origin = 'https://example.org';
    const middleware = createCorsMiddleware({ ...config, extra: { router: { origin } } });
    middleware(
      asRequest({ url: 'http://localhost:8081/foo/bar?alpha=beta#gamma', headers: { origin } }),
      res,
      next
    );
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(origin);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it('should prevent metro reset the hardcoded CORS header', () => {
    const origin = 'http://devtools';
    middleware(
      asRequest({ url: 'http://devtools:8081/index.map', headers: { origin } }),
      res,
      next
    );
    // Simulate metro to reset the hardcoded CORS header
    res.setHeader('Access-Control-Allow-Origin', 'devtools://devtools');

    expect(resHeaders['Access-Control-Allow-Origin']).toBe(origin);
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it('should show explicit error from disallowed CORS', () => {
    const origin = 'https://example.org/';
    middleware(asRequest({ url: 'http://localhost:8081/', headers: { origin } }), res, next);
    expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('should show explicit error from disallowed CORS to a full URL request', () => {
    // Though browsers don't send the full URL in the Origin header, we should support it
    const origin = 'https://example.org/foo/bar?alpha=beta#gamma';
    middleware(
      asRequest({ url: 'http://localhost:8081/foo/bar?alpha=beta#gamma', headers: { origin } }),
      res,
      next
    );
    expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('should allow a same-origin request with an opaque "null" origin', () => {
    middleware(
      asRequest({
        url: '/no-referrer-form',
        headers: { host: 'localhost:8081', origin: 'null', 'sec-fetch-site': 'same-origin' },
      }),
      res,
      next
    );
    expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });

  it.each(['cross-site', 'same-site', 'none'])(
    'should reject an opaque "null" origin with Sec-Fetch-Site: %s',
    (secFetchSite) => {
      middleware(
        asRequest({
          url: '/no-referrer-form',
          headers: { host: 'localhost:8081', origin: 'null', 'sec-fetch-site': secFetchSite },
        }),
        res,
        next
      );
      expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
      expect(next).toHaveBeenCalled();
      expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
      expect(next.mock.calls[0][0].message).toMatch(/Unauthorized request from null/);
    }
  );

  it('should reject an opaque "null" origin without Sec-Fetch-Site', () => {
    middleware(
      asRequest({ url: '/', headers: { host: 'localhost:8081', origin: 'null' } }),
      res,
      next
    );
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('should reject an unparsable origin instead of throwing', () => {
    expect(() =>
      middleware(
        asRequest({ url: '/', headers: { host: 'localhost:8081', origin: 'not a url' } }),
        res,
        next
      )
    ).not.toThrow();
    expect(resHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(next.mock.calls[0][0].message).toMatch(/Unauthorized request from not a url/);
  });

  it('Advanced CORS like preflight requests are not supported', () => {
    const origin = 'http://devtools';
    middleware(
      asRequest({
        url: 'http://devtools:8081/',
        headers: { origin, 'Access-Control-Request-Method': 'DELETE' },
        method: 'OPTIONS',
      }),
      res,
      next
    );
    expect(resHeaders['Access-Control-Allow-Origin']).toBe(origin);
    expect(resHeaders['Access-Control-Allow-Methods']).toBeUndefined();
    expect(next).toHaveBeenCalled();
    expect(next.mock.calls[0][0]).not.toBeInstanceOf(Error);
  });
});

describe(createWebSocketOriginValidator, () => {
  const isAllowedOrigin = createWebSocketOriginValidator({
    name: 'test',
    slug: 'test',
    extra: { router: { origin: 'https://app.example.com' } },
  });
  const asRequest = (headers: Record<string, string>) => ({ headers }) as ServerRequest;

  it.each([
    ['a client without an Origin header', { host: 'localhost:8081' }],
    ['the dev server origin', { host: 'localhost:8081', origin: 'http://localhost:8081' }],
    [
      'the dev server LAN origin',
      { host: '192.168.1.10:8081', origin: 'http://192.168.1.10:8081' },
    ],
    [
      'the forwarded host of a tunnel',
      {
        host: 'localhost:8081',
        origin: 'https://abc.exp.direct',
        forwarded: 'host=abc.exp.direct;proto=https',
      },
    ],
    ["expo-router's origin", { host: 'localhost:8081', origin: 'https://app.example.com' }],
    ['Chrome DevTools', { host: 'localhost:8081', origin: 'devtools://devtools' }],
  ])('allows %s', (_name, headers) => {
    expect(isAllowedOrigin(asRequest(headers))).toBe(true);
  });

  it.each([
    [
      'a page on another localhost port',
      { host: 'localhost:8081', origin: 'http://localhost:3000' },
    ],
    [
      'a 127.0.0.1 page for a localhost host',
      { host: 'localhost:8081', origin: 'http://127.0.0.1:8081' },
    ],
    ['another site', { host: 'localhost:8081', origin: 'https://evil.example' }],
    ['an opaque origin', { host: 'localhost:8081', origin: 'null' }],
  ])('rejects %s', (_name, headers) => {
    expect(isAllowedOrigin(asRequest(headers))).toBe(false);
  });
});

describe(_isLocalHostname, () => {
  it('accepts localhost', () => {
    expect(_isLocalHostname('localhost')).toBe(true);
  });

  it('accepts 127.0.0.1 and related IPs', () => {
    expect(_isLocalHostname('127.0.0.1')).toBe(true);
    expect(_isLocalHostname('127.255.255.255')).toBe(true);
    // rejects invalid IP
    expect(_isLocalHostname('127.999.999.999')).toBe(false);
    expect(_isLocalHostname('127.0.0.999')).toBe(false);
    // rejects unrelated IP
    expect(_isLocalHostname('128.0.0.1')).toBe(false);
  });

  it('accepts IPv6 local address', () => {
    expect(_isLocalHostname('::ffff:127.0.0.1')).toBe(true);
    expect(_isLocalHostname('::ffff:127.1.1.1')).toBe(true);
    expect(_isLocalHostname('::1')).toBe(true);
    // rejects unrelated IPv6 addresses
    expect(_isLocalHostname('::2')).toBe(false);
    expect(_isLocalHostname('::ffff:0.0.0.1')).toBe(false);
  });

  it('rejects other hostnames', () => {
    expect(_isLocalHostname('localghost')).toBe(false);
    expect(_isLocalHostname('example.com')).toBe(false);
  });

  it('rejects dot-free hostnames that merely start with 127', () => {
    expect(_isLocalHostname('127a1b1c1')).toBe(false);
    expect(_isLocalHostname('127x999x999x999')).toBe(false);
  });
});
