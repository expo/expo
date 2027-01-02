import type { IncomingMessage } from 'node:http';

import {
  isLocalRequest,
  isLoopbackHostname,
  isMatchingOrigin,
  isOriginMatchingHost,
  parseForwardedRequestInfo,
  unwrapIpv4MappedAddress,
} from '../net';

function createRequest(
  socket: Partial<IncomingMessage['socket']>,
  headers: Parameters<typeof isLocalRequest>[0]['headers'] = {}
): Parameters<typeof isLocalRequest>[0] {
  return { socket: socket as IncomingMessage['socket'], headers };
}

describe(isLocalRequest, () => {
  it.each([
    ['127.0.0.1', 'IPv4'],
    ['::ffff:127.0.0.1', 'IPv6'],
    ['::1', 'IPv6'],
  ])('accepts direct requests from %s', (remoteAddress, remoteFamily) => {
    expect(isLocalRequest(createRequest({ remoteAddress, remoteFamily }))).toBe(true);
  });

  it('accepts a same-device request to its LAN address', () => {
    const address = '192.168.1.10';
    const req = createRequest(
      { localAddress: address, remoteAddress: address, remoteFamily: 'IPv4' },
      { host: `${address}:8081` }
    );
    expect(isLocalRequest(req)).toBe(true);
  });

  it.each(['10.0.0.2', '100.0.0.1', '192.0.2.1'])(
    'rejects remote clients at %s',
    (remoteAddress) => {
      expect(
        isLocalRequest(
          createRequest({ localAddress: '127.0.0.1', remoteAddress, remoteFamily: 'IPv4' })
        )
      ).toBe(false);
    }
  );

  it.each([
    ['x-forwarded-proto', 'https'],
    ['x-forwarded-host', 'tunnel.example'],
    ['x-forwarded-for', '192.0.2.1'],
    ['forwarded', 'PROTO=https'],
  ])('rejects a loopback request with %s', (header, value) => {
    const req = createRequest(
      { remoteAddress: '127.0.0.1', remoteFamily: 'IPv4' },
      { [header]: value }
    );
    expect(isLocalRequest(req)).toBe(false);
  });

  it('rejects a loopback request when an earlier Forwarded field contains a protocol', () => {
    const req = createRequest(
      { remoteAddress: '127.0.0.1', remoteFamily: 'IPv4' },
      { forwarded: ['PROTO=https', 'by=_proxy'] }
    );
    expect(isLocalRequest(req)).toBe(false);
  });

  it.each([
    ['x-forwarded-for', '::ffff:127.0.0.1'],
    ['x-forwarded-host', '[::ffff:127.0.0.1]'],
  ])('accepts an IPv4-mapped loopback address in %s', (header, value) => {
    const req = createRequest(
      { remoteAddress: '127.0.0.1', remoteFamily: 'IPv4' },
      { [header]: value }
    );
    expect(isLocalRequest(req)).toBe(true);
  });

  it.each([
    { value: '127.0.0.1, ::1', local: true },
    { value: ['127.0.0.1, ::1', ' ::ffff:127.0.0.1 '], local: true },
    { value: '192.0.2.1, 127.0.0.1', local: false },
    { value: ['192.0.2.1', '127.0.0.1, ::1'], local: false },
  ])('classifies the X-Forwarded-For chain $value as local=$local', ({ value, local }) => {
    const req = createRequest(
      { remoteAddress: '127.0.0.1', remoteFamily: 'IPv4' },
      { 'x-forwarded-for': value }
    );
    expect(isLocalRequest(req)).toBe(local);
  });

  it('keeps a forwarded socket non-local for subsequent requests', () => {
    const socket = { remoteAddress: '127.0.0.1', remoteFamily: 'IPv4' };
    expect(isLocalRequest(createRequest(socket))).toBe(true);
    expect(isLocalRequest(createRequest(socket, { 'x-forwarded-proto': 'https' }))).toBe(false);
    expect(isLocalRequest(createRequest(socket))).toBe(false);
  });
});

describe(isMatchingOrigin, () => {
  it('returns true when no Origin header was sent', () => {
    expect(isMatchingOrigin({ headers: {} }, 'http://127.0.0.1:8181')).toBe(true);
  });

  it('returns true when Origin header matches expected Host', () => {
    expect(
      isMatchingOrigin({ headers: { origin: 'http://127.0.0.1:8181' } }, 'http://127.0.0.1:8181')
    ).toBe(true);
    expect(
      isMatchingOrigin({ headers: { origin: 'http://127.0.0.1:8180' } }, 'http://127.0.0.1:8181')
    ).toBe(false);
    expect(
      isMatchingOrigin({ headers: { origin: 'https://127.0.0.1:8181' } }, 'http://127.0.0.1:8181')
    ).toBe(true);
    expect(isMatchingOrigin({ headers: { origin: 'http://other' } }, 'http://127.0.0.1:8181')).toBe(
      false
    );
  });

  it.each([
    ['http://localhost:8181', 'http://127.0.0.1:8181'],
    ['http://127.0.0.1:8181', 'http://localhost:8181'],
    ['http://[::1]:8181', 'http://localhost:8181'],
    ['http://localhost', 'http://127.0.0.1:80'],
    ['https://localhost', 'https://[::1]:443'],
  ])('matches loopback origin %s to %s on the same port', (origin, serverBaseUrl) => {
    expect(isMatchingOrigin({ headers: { origin } }, serverBaseUrl)).toBe(true);
  });

  it('requires the same effective port and two loopback hostnames to match aliases', () => {
    const request = { headers: { origin: 'http://localhost' } };

    expect(isMatchingOrigin(request, 'https://[::1]')).toBe(false);
    expect(isMatchingOrigin(request, 'http://example.com')).toBe(false);
    expect(isMatchingOrigin(request, 'http://[::1]')).toBe(true);
  });

  it('treats a malformed Origin header as untrusted', () => {
    expect(isMatchingOrigin({ headers: { origin: 'not-a-url' } }, 'http://127.0.0.1:8181')).toBe(
      false
    );
  });
});

describe(isOriginMatchingHost, () => {
  it.each([
    { forwarded: 'host="proxy.test:80";proto=https' },
    { 'x-forwarded-host': 'proxy.test:80', 'x-forwarded-proto': 'https' },
  ])('preserves the non-default HTTPS port in %j', (forwardingHeaders) => {
    expect(
      isOriginMatchingHost({
        headers: {
          ...forwardingHeaders,
          origin: 'https://proxy.test:80',
          host: 'localhost:8081',
        },
      })
    ).toBe(true);
  });
});

describe(parseForwardedRequestInfo, () => {
  const asReq = (headers: Record<string, string>) => ({ headers });

  it(`returns null when the request was not forwarded`, () => {
    expect(parseForwardedRequestInfo(asReq({ host: 'localhost:8081' }))).toBeNull();
  });

  it(`parses the RFC 7239 "Forwarded" header`, () => {
    expect(
      parseForwardedRequestInfo(asReq({ forwarded: 'host="proxy.test:4443";proto=https' }))
    ).toEqual({ authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: true });
  });

  it(`parses unquoted and reordered "Forwarded" parameters`, () => {
    expect(
      parseForwardedRequestInfo(asReq({ forwarded: 'for=192.0.2.1;proto=http;host=proxy.test' }))
    ).toEqual({ authority: 'proxy.test', protocol: 'http', viaForwardedHeader: true });
  });

  it(`uses the first element when a proxy chain appended to "Forwarded"`, () => {
    expect(
      parseForwardedRequestInfo(
        asReq({ forwarded: 'host="proxy.test:4443";proto=https, host=inner.test;proto=http' })
      )
    ).toEqual({ authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: true });
  });

  it(`falls back to the "X-Forwarded-*" headers`, () => {
    expect(
      parseForwardedRequestInfo(
        asReq({ 'x-forwarded-host': 'proxy.test:4443', 'x-forwarded-proto': 'https' })
      )
    ).toEqual({ authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: false });
  });

  it(`uses the first value of comma-separated "X-Forwarded-*" headers`, () => {
    expect(
      parseForwardedRequestInfo(
        asReq({ 'x-forwarded-host': 'proxy.test, inner.test', 'x-forwarded-proto': 'https, http' })
      )
    ).toEqual({ authority: 'proxy.test', protocol: 'https', viaForwardedHeader: false });
  });

  it(`prefers "Forwarded" over the "X-Forwarded-*" headers`, () => {
    expect(
      parseForwardedRequestInfo(
        asReq({
          forwarded: 'host=proxy.test;proto=https',
          'x-forwarded-host': 'ignored.test',
          'x-forwarded-proto': 'http',
        })
      )
    ).toEqual({ authority: 'proxy.test', protocol: 'https', viaForwardedHeader: true });
  });

  it(`returns the protocol alone when no host was forwarded`, () => {
    expect(parseForwardedRequestInfo(asReq({ 'x-forwarded-proto': 'https' }))).toEqual({
      protocol: 'https',
      viaForwardedHeader: false,
    });
  });

  it(`returns the authority alone when no protocol was forwarded`, () => {
    expect(parseForwardedRequestInfo(asReq({ 'x-forwarded-host': 'proxy.test:4443' }))).toEqual({
      authority: 'proxy.test:4443',
      viaForwardedHeader: false,
    });
  });

  it(`normalizes the authority and drops anything but host and port`, () => {
    expect(
      parseForwardedRequestInfo(asReq({ 'x-forwarded-host': 'user@Proxy.TEST:4443/../evil' }))
    ).toEqual({ authority: 'proxy.test:4443', viaForwardedHeader: false });
  });

  it(`treats the authority as proxy-added when only "X-Forwarded-Host" carries it`, () => {
    expect(
      parseForwardedRequestInfo(
        asReq({ forwarded: 'proto=https', 'x-forwarded-host': 'proxy.test:4443' })
      )
    ).toEqual({ authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: false });
  });

  it(`ignores unusable values`, () => {
    expect(parseForwardedRequestInfo(asReq({ 'x-forwarded-host': '' }))).toBeNull();
    expect(parseForwardedRequestInfo(asReq({ 'x-forwarded-host': 'not a host' }))).toBeNull();
    expect(parseForwardedRequestInfo(asReq({ 'x-forwarded-proto': 'gopher' }))).toBeNull();
    expect(parseForwardedRequestInfo(asReq({ forwarded: 'for=192.0.2.1' }))).toBeNull();
  });
});

describe(isLoopbackHostname, () => {
  it('accepts localhost', () => {
    expect(isLoopbackHostname('localhost')).toBe(true);
  });

  it('accepts 127.0.0.1 and related IPs', () => {
    expect(isLoopbackHostname('127.0.0.1')).toBe(true);
    expect(isLoopbackHostname('127.255.255.255')).toBe(true);
    // rejects invalid IP
    expect(isLoopbackHostname('127.999.999.999')).toBe(false);
    expect(isLoopbackHostname('127.0.0.999')).toBe(false);
    // rejects unrelated IP
    expect(isLoopbackHostname('128.0.0.1')).toBe(false);
  });

  it('accepts IPv6 local address', () => {
    expect(isLoopbackHostname('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackHostname('::ffff:127.1.1.1')).toBe(true);
    expect(isLoopbackHostname('::1')).toBe(true);
    // rejects unrelated IPv6 addresses
    expect(isLoopbackHostname('::2')).toBe(false);
    expect(isLoopbackHostname('::ffff:0.0.0.1')).toBe(false);
  });

  it('rejects other hostnames', () => {
    expect(isLoopbackHostname('localghost')).toBe(false);
    expect(isLoopbackHostname('example.com')).toBe(false);
  });

  it('rejects dot-free hostnames that merely start with 127', () => {
    expect(isLoopbackHostname('127a1b1c1')).toBe(false);
    expect(isLoopbackHostname('127x999x999x999')).toBe(false);
  });
});

describe(unwrapIpv4MappedAddress, () => {
  it('unwraps IPv4-mapped IPv6 addresses', () => {
    expect(unwrapIpv4MappedAddress('::ffff:127.0.0.1')).toBe('127.0.0.1');
    expect(unwrapIpv4MappedAddress('::FFFF:172.30.0.2')).toBe('172.30.0.2');
  });

  it('leaves non-mapped addresses unchanged', () => {
    expect(unwrapIpv4MappedAddress('127.0.0.1')).toBe('127.0.0.1');
    expect(unwrapIpv4MappedAddress('::1')).toBe('::1');
    expect(unwrapIpv4MappedAddress('fe80::1')).toBe('fe80::1');
    expect(unwrapIpv4MappedAddress('::ffff:not-an-ip')).toBe('::ffff:not-an-ip');
  });
});
