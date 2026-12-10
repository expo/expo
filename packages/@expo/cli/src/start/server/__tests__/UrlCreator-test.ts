import * as Log from '../../../log';
import { isInteractive } from '../../../utils/interactive';
import * as ip from '../../../utils/ip';
import { UrlCreator } from '../UrlCreator';

jest.mock('../../../log');
jest.mock('../../../utils/interactive', () => ({
  isInteractive: jest.fn(() => true),
}));

const NO_DEV_MENU_QUERY =
  '__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1';

beforeEach(() => {
  delete process.env.EXPO_NO_DEV_MENU;
  jest.mocked(isInteractive).mockReturnValue(true);
});

function createDefaultCreator(overrides?: {
  getProxyUrl?: () => string;
  getHostnameOverride?: () => string | null;
}) {
  return new UrlCreator(
    {},
    { getPort: () => 8081, getTunnelUrl: () => `http://tunnel.dev/`, ...overrides }
  );
}

describe('constructLoadingUrl', () => {
  it(`creates default`, () => {
    expect(createDefaultCreator().constructLoadingUrl({}, 'ios')).toMatchInlineSnapshot(
      `"http://100.100.1.100:8081/_expo/loading?platform=ios"`
    );
    expect(createDefaultCreator().constructLoadingUrl({}, 'android')).toMatchInlineSnapshot(
      `"http://100.100.1.100:8081/_expo/loading?platform=android"`
    );
  });
  it(`creates tunnel`, () => {
    expect(
      createDefaultCreator().constructLoadingUrl({ hostType: 'tunnel' }, 'ios')
    ).toMatchInlineSnapshot(`"http://tunnel.dev/_expo/loading?platform=ios"`);
  });
  it(`allows any scheme`, () => {
    expect(
      createDefaultCreator().constructLoadingUrl({ scheme: 'my-scheme' }, 'android')
    ).toMatchInlineSnapshot(`"my-scheme://100.100.1.100:8081/_expo/loading?platform=android"`);
  });
  it(`allows null platform`, () => {
    expect(createDefaultCreator().constructLoadingUrl({}, null)).toMatchInlineSnapshot(
      `"http://100.100.1.100:8081/_expo/loading"`
    );
  });
  it(`ignores EXPO_NO_DEV_MENU`, () => {
    process.env.EXPO_NO_DEV_MENU = '1';
    expect(createDefaultCreator().constructLoadingUrl({}, 'ios')).toBe(
      'http://100.100.1.100:8081/_expo/loading?platform=ios'
    );
  });
});

describe('constructExpoGoUrl', () => {
  it(`creates default`, () => {
    expect(createDefaultCreator().constructExpoGoUrl()).toBe('exp://100.100.1.100:8081');
  });
  it(`uses the exps scheme`, () => {
    expect(createDefaultCreator().constructExpoGoUrl({}, 'exps')).toBe('exps://100.100.1.100:8081');
  });
  it(`ignores a custom scheme option`, () => {
    expect(createDefaultCreator().constructExpoGoUrl({ scheme: 'foobar' })).toBe(
      'exp://100.100.1.100:8081'
    );
  });
  it(`appends the dev menu launch params when EXPO_NO_DEV_MENU is set`, () => {
    process.env.EXPO_NO_DEV_MENU = '1';
    expect(createDefaultCreator().constructExpoGoUrl()).toBe(
      `exp://100.100.1.100:8081?${NO_DEV_MENU_QUERY}`
    );
  });
});

describe('constructDevClientUrl', () => {
  it(`returns null when no custom scheme can be resolved`, () => {
    expect(createDefaultCreator().constructDevClientUrl({})).toEqual(null);
  });
  it(`returns null when the custom scheme is restricted`, () => {
    expect(createDefaultCreator().constructDevClientUrl({ scheme: 'http' })).toEqual(null);
    expect(createDefaultCreator().constructDevClientUrl({ scheme: 'https' })).toEqual(null);
  });
  it(`returns null when protocol contains "_" characters`, () => {
    expect(
      createDefaultCreator().constructDevClientUrl({ scheme: 'dev.expo.invalid_node_protocol' })
    ).toEqual(null);
  });
  it(`creates default`, () => {
    expect(createDefaultCreator().constructDevClientUrl({ scheme: 'bacon' })).toMatchInlineSnapshot(
      `"bacon://?__expo_url=http%3A%2F%2F100.100.1.100%3A8081"`
    );
  });
  it(`uses the forwarded address`, () => {
    expect(
      createDefaultCreator().constructDevClientUrl({
        scheme: 'bacon',
        forwarded: { authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: true },
      })
    ).toMatchInlineSnapshot(`"bacon://?__expo_url=https%3A%2F%2Fproxy.test%3A4443"`);
  });
  it(`creates tunnel`, () => {
    const creator = createDefaultCreator();
    creator.defaults.hostType = 'tunnel';
    expect(creator.constructDevClientUrl({ scheme: 'bacon' })).toBe(
      'bacon://?__expo_url=http%3A%2F%2Ftunnel.dev'
    );
    expect(creator.constructDevClientUrl({ scheme: 'bacon', hostType: 'lan' })).toBe(
      'bacon://?__expo_url=http%3A%2F%2F100.100.1.100%3A8081'
    );
  });
  it(`creates localhost`, () => {
    expect(
      createDefaultCreator().constructDevClientUrl({ scheme: 'bacon', hostType: 'localhost' })
    ).toMatchInlineSnapshot(`"bacon://?__expo_url=http%3A%2F%2F127.0.0.1%3A8081"`);
  });
  it(`uses custom hostname`, () => {
    expect(
      createDefaultCreator().constructDevClientUrl({ scheme: 'bacon', hostname: 'foobar.dev' })
    ).toMatchInlineSnapshot(`"bacon://?__expo_url=http%3A%2F%2Ffoobar.dev%3A8081"`);
  });
  it(`appends the dev menu launch params when EXPO_NO_DEV_MENU is set`, () => {
    process.env.EXPO_NO_DEV_MENU = '1';
    expect(createDefaultCreator().constructDevClientUrl({ scheme: 'bacon' })).toBe(
      `bacon://?__expo_url=http%3A%2F%2F100.100.1.100%3A8081&${NO_DEV_MENU_QUERY}`
    );
  });
  it(`appends the dev menu launch params when the process is not interactive`, () => {
    jest.mocked(isInteractive).mockReturnValue(false);
    expect(createDefaultCreator().constructDevClientUrl({ scheme: 'bacon' })).toBe(
      `bacon://?__expo_url=http%3A%2F%2F100.100.1.100%3A8081&${NO_DEV_MENU_QUERY}`
    );
  });
  it(`keeps the dev menu when EXPO_NO_DEV_MENU=0 in a non-interactive process`, () => {
    jest.mocked(isInteractive).mockReturnValue(false);
    process.env.EXPO_NO_DEV_MENU = '0';
    expect(createDefaultCreator().constructDevClientUrl({ scheme: 'bacon' })).toBe(
      'bacon://?__expo_url=http%3A%2F%2F100.100.1.100%3A8081'
    );
  });
});

describe('constructUrl', () => {
  it(`uses the forwarded authority`, () => {
    expect(
      createDefaultCreator().constructUrl({
        scheme: 'http',
        forwarded: { authority: 'proxy.test:4443', protocol: undefined, viaForwardedHeader: true },
      })
    ).toMatchInlineSnapshot(`"http://proxy.test:4443"`);
  });
  it(`uses the forwarded authority without a port`, () => {
    expect(
      createDefaultCreator().constructUrl({
        scheme: 'http',
        forwarded: { authority: 'proxy.test', protocol: undefined, viaForwardedHeader: true },
      })
    ).toMatchInlineSnapshot(`"http://proxy.test"`);
  });
  it(`uses the forwarded authority over a requested hostname and the tunnel`, () => {
    expect(
      createDefaultCreator().constructUrl({
        hostname: 'foobar.dev',
        hostType: 'tunnel',
        forwarded: { authority: 'proxy.test:4443', protocol: undefined, viaForwardedHeader: true },
      })
    ).toMatchInlineSnapshot(`"http://proxy.test:4443"`);
  });
  it(`ignores a forwarded protocol without an authority`, () => {
    expect(
      createDefaultCreator().constructUrl({
        forwarded: { authority: undefined, protocol: 'https', viaForwardedHeader: false },
      })
    ).toMatchInlineSnapshot(`"http://100.100.1.100:8081"`);
  });
  it(`keeps the proxy url over the forwarded authority`, () => {
    expect(
      createDefaultCreator({ getProxyUrl: () => 'http://expo.dev' }).constructUrl({
        forwarded: { authority: 'proxy.test:4443', protocol: undefined, viaForwardedHeader: true },
      })
    ).toMatchInlineSnapshot(`"http://expo.dev"`);
  });
  it(`skips default port with proxy url`, () => {
    expect(
      createDefaultCreator({ getProxyUrl: () => 'http://expo.dev' }).constructUrl({})
    ).toMatchInlineSnapshot(`"http://expo.dev"`);
  });

  it(`creates default`, () => {
    expect(createDefaultCreator().constructUrl({})).toMatchInlineSnapshot(
      `"http://100.100.1.100:8081"`
    );
  });
  it(`uses custom scheme`, () => {
    expect(createDefaultCreator().constructUrl({ scheme: 'exp' })).toMatchInlineSnapshot(
      `"exp://100.100.1.100:8081"`
    );
  });
  it(`ignores EXPO_NO_DEV_MENU`, () => {
    process.env.EXPO_NO_DEV_MENU = '1';
    expect(createDefaultCreator().constructUrl({ scheme: 'exp' })).toBe('exp://100.100.1.100:8081');
  });
  it(`uses localhost`, () => {
    expect(createDefaultCreator().constructUrl({ hostType: 'localhost' })).toMatchInlineSnapshot(
      `"http://127.0.0.1:8081"`
    );
  });
  it(`uses lan`, () => {
    expect(createDefaultCreator().constructUrl({ hostType: 'lan' })).toMatchInlineSnapshot(
      `"http://100.100.1.100:8081"`
    );
  });
  it(`uses tunnel`, () => {
    expect(createDefaultCreator().constructUrl({ hostType: 'tunnel' })).toMatchInlineSnapshot(
      `"http://tunnel.dev"`
    );
  });
  it(`uses defaults`, () => {
    expect(
      new UrlCreator({ scheme: 'foobar' }, { getPort: () => 8081 }).constructUrl({})
    ).toMatchInlineSnapshot(`"foobar://100.100.1.100:8081"`);
  });
  it(`uses function options over defaults`, () => {
    expect(
      new UrlCreator({ scheme: 'foobar' }, { getPort: () => 8081 }).constructUrl({
        scheme: 'newer',
      })
    ).toMatchInlineSnapshot(`"newer://100.100.1.100:8081"`);
  });
  it(`warns when tunnel isn't available`, () => {
    jest.mocked(Log.warn).mockClear();
    expect(
      new UrlCreator({}, { getPort: () => 8081, getTunnelUrl: () => null }).constructUrl({
        hostType: 'tunnel',
      })
    ).toMatchInlineSnapshot(`"http://100.100.1.100:8081"`);
    expect(Log.warn).toHaveBeenCalledTimes(1);
    expect(Log.warn).toHaveBeenCalledWith(expect.stringMatching(/Tunnel/));
  });
  it(`changes hostname 'localhost' to '127.0.0.1'`, () => {
    expect(createDefaultCreator().constructUrl({ hostname: 'localhost' })).toMatchInlineSnapshot(
      `"http://127.0.0.1:8081"`
    );
  });
  it(`uses a custom hostname`, () => {
    expect(createDefaultCreator().constructUrl({ hostname: 'foobar.dev' })).toMatchInlineSnapshot(
      `"http://foobar.dev:8081"`
    );
  });
  it(`uses proxy url over every other host`, () => {
    expect(
      createDefaultCreator({ getProxyUrl: () => 'http://localhost:9999' }).constructUrl({
        // scheme will be used, all others will be ignored...
        scheme: 'foobar',
        hostType: 'tunnel',
        hostname: 'foobar.dev',
      })
    ).toMatchInlineSnapshot(`"foobar://localhost:9999"`);
  });
  it(`uses hostname override over a custom hostname`, () => {
    expect(
      createDefaultCreator({ getHostnameOverride: () => 'override.dev' }).constructUrl({
        hostname: 'foobar.dev',
      })
    ).toMatchInlineSnapshot(`"http://override.dev:8081"`);
  });
  it(`ignores a missing hostname override`, () => {
    expect(
      createDefaultCreator({ getHostnameOverride: () => null }).constructUrl({})
    ).toMatchInlineSnapshot(`"http://100.100.1.100:8081"`);
  });
  it(`reads the hostname override on every url`, () => {
    let hostname = 'first.dev';
    const urlCreator = createDefaultCreator({ getHostnameOverride: () => hostname });
    expect(urlCreator.constructUrl({})).toBe('http://first.dev:8081');
    hostname = 'second.dev';
    expect(urlCreator.constructUrl({})).toBe('http://second.dev:8081');
  });
});

describe('HTTPS tunnel transport', () => {
  const creator = new UrlCreator(
    { hostType: 'tunnel', scheme: 'myapp' },
    { getPort: () => 8081, getTunnelUrl: () => 'https://project.on.expo.app:4443/' }
  );

  it('converts the resolved transport to the Expo Go scheme', () => {
    expect(creator.constructExpoGoUrl()).toBe('exps://project.on.expo.app:4443');
    expect(creator.constructExpoGoUrl({ hostType: 'lan' })).toBe('exp://100.100.1.100:8081');
    expect(createDefaultCreator().constructExpoGoUrl({ hostType: 'tunnel' })).toBe(
      'exp://tunnel.dev'
    );
  });

  it('resolves a tunnel selected per call for both runtimes', () => {
    const perCallCreator = new UrlCreator(
      { scheme: 'myapp' },
      { getPort: () => 8081, getTunnelUrl: () => 'https://project.on.expo.app/' }
    );
    expect(perCallCreator.constructExpoGoUrl({ hostType: 'tunnel' })).toBe(
      'exps://project.on.expo.app'
    );
    expect(perCallCreator.constructDevClientUrl({ hostType: 'tunnel' })).toBe(
      'myapp://?__expo_url=https%3A%2F%2Fproject.on.expo.app'
    );
  });

  it('resolves HTTPS proxy transport before choosing the Expo Go scheme', () => {
    expect(
      createDefaultCreator({ getProxyUrl: () => 'https://proxy.test:4443' }).constructExpoGoUrl()
    ).toBe('exps://proxy.test:4443');
  });

  it('uses a forwarded HTTPS address for Expo Go', () => {
    const forwarded = {
      authority: 'forwarded.test:4443',
      protocol: 'https' as const,
      viaForwardedHeader: true,
    };
    expect(creator.constructExpoGoUrl({ forwarded })).toBe('exps://forwarded.test:4443');
  });
});

it('does not discover a LAN address for localhost URL creation', async () => {
  const discover = jest.spyOn(ip, 'getGatewayAsync');
  const discoverSync = jest.spyOn(ip, 'getGateway');
  try {
    const creator = await UrlCreator.init({ hostType: 'localhost' }, { getPort: () => 8081 });
    expect(creator.constructUrl()).toBe('http://127.0.0.1:8081');
    expect(discover).not.toHaveBeenCalled();
    expect(discoverSync).not.toHaveBeenCalled();
  } finally {
    discover.mockRestore();
    discoverSync.mockRestore();
  }
});

it('preserves LAN overrides and the default route on a localhost creator', async () => {
  const creator = await UrlCreator.init({ hostType: 'localhost' }, { getPort: () => 8081 });
  expect(creator.constructUrl()).toBe('http://127.0.0.1:8081');
  expect(creator.constructUrl({ hostType: 'lan' })).toBe('http://100.100.1.100:8081');
  expect(creator.getDefaultRouteAddress()).toBe('100.100.1.100');
});

describe('isDevServerUrl', () => {
  it('accepts the dev server port on this computer, the tunnel, and the proxy', () => {
    const creator = createDefaultCreator({ getHostnameOverride: () => 'dev.test' });
    const fromThisComputer = { isLoopbackRequest: true };
    expect(creator.isDevServerUrl('http://localhost:8081/index.bundle', fromThisComputer)).toBe(
      true
    );
    expect(creator.isDevServerUrl('http://127.0.0.1:8081/index.bundle', fromThisComputer)).toBe(
      true
    );
    expect(creator.isDevServerUrl('http://dev.test:8081/index.bundle')).toBe(true);
    expect(creator.isDevServerUrl('http://tunnel.dev/index.bundle')).toBe(true);
    expect(creator.isDevServerUrl('https://tunnel.dev/index.bundle')).toBe(true);
    expect(
      createDefaultCreator({ getProxyUrl: () => 'https://proxy.test' }).isDevServerUrl(
        'https://proxy.test/index.bundle'
      )
    ).toBe(true);
  });

  it('accepts a dev server on the default HTTP port', () => {
    const creator = new UrlCreator({}, { getPort: () => 80 });
    const fromThisComputer = { isLoopbackRequest: true };
    expect(creator.isDevServerUrl('http://localhost/index.bundle', fromThisComputer)).toBe(true);
    expect(creator.isDevServerUrl('http://localhost:80/index.bundle', fromThisComputer)).toBe(true);
  });

  it('rejects a loopback address for a request from another device', () => {
    const creator = createDefaultCreator();
    expect(creator.isDevServerUrl('http://localhost:8081/index.bundle')).toBe(false);
    expect(creator.isDevServerUrl('http://127.0.0.1:8081/index.bundle')).toBe(false);
    expect(creator.isDevServerUrl('http://[::1]:8081/index.bundle')).toBe(false);
    expect(
      createDefaultCreator({ getProxyUrl: () => 'http://localhost:9000' }).isDevServerUrl(
        'http://localhost:9000/index.bundle'
      )
    ).toBe(false);
  });

  it('rejects other hosts, ports, protocols, and relative URLs', () => {
    const creator = createDefaultCreator();
    expect(creator.isDevServerUrl('http://attacker.test:8081/index.bundle')).toBe(false);
    expect(creator.isDevServerUrl('http://127.0.0.1:8082/index.bundle')).toBe(false);
    expect(creator.isDevServerUrl('https://127.0.0.1:8081/index.bundle')).toBe(false);
    expect(creator.isDevServerUrl('index.bundle')).toBe(false);
    expect(
      createDefaultCreator({ getProxyUrl: () => 'http://localhost:9000' }).isDevServerUrl(
        'http://localhost:8082/index.bundle'
      )
    ).toBe(false);
  });
});
