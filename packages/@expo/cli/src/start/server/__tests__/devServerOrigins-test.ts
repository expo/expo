import { createWebSocketOriginValidator } from '../devServerOrigins';

describe(createWebSocketOriginValidator, () => {
  const isAllowedOrigin = createWebSocketOriginValidator({
    name: 'test',
    slug: 'test',
    extra: { router: { origin: 'https://app.example.com' } },
  });
  const asRequest = (headers: Record<string, string>) =>
    ({ headers }) as Parameters<typeof isAllowedOrigin>[0];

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
