import type { IncomingMessage } from 'node:http';

import { isLocalRequest, isMatchingOrigin } from '../net';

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
