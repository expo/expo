import assert from 'assert';
import os from 'os';
import { URL } from 'url';

import * as Log from '../../log';
import { env } from '../../utils/env';
import { isInteractive } from '../../utils/interactive';
import type { GatewayInfo } from '../../utils/ip';
import { getGateway, getGatewayAsync } from '../../utils/ip';
import { debugEvent } from './events';
import type { ForwardedRequestInfo } from './middleware/resolveForwarded';

export interface CreateURLOptions {
  /** URL scheme to use when opening apps in custom runtimes. */
  scheme?: string | null;
  /** Type of dev server host to use. */
  hostType?: 'localhost' | 'lan' | 'tunnel';
  /** Requested hostname. */
  hostname?: string | null;
  /** Address the client used to reach the dev server, from a forwarded request */
  forwarded?: ForwardedRequestInfo | null;
}

/** Reserved launch URL params that keep the dev menu closed for that launch. Only `__expo_disable_onboarding` is persisted. */
const NO_DEV_MENU_LAUNCH_QUERY =
  '__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1';

/** `EXPO_NO_DEV_MENU` wins when set; otherwise hide the dev menu in non-interactive runs (CI, agents, piped output). */
function shouldHideDevMenu(): boolean {
  return process.env.EXPO_NO_DEV_MENU == null ? !isInteractive() : env.EXPO_NO_DEV_MENU;
}

function withDevMenuLaunchParams(url: string): string {
  if (!shouldHideDevMenu()) {
    return url;
  }
  return url + (url.includes('?') ? '&' : '?') + NO_DEV_MENU_LAUNCH_QUERY;
}

interface UrlComponents {
  port: string;
  hostname: string;
  protocol: string;
}

interface BundlerInfo {
  getPort(): number;
  getTunnelUrl?(): string | null;
  /** Hostname that replaces the requested or LAN host. The proxy and tunnel URLs still win over it. */
  getHostnameOverride?(): string | null;
  /** Proxy URL that replaces the host and port of every URL. Read before every other host. */
  getProxyUrl?(): string;
}

export class UrlCreator {
  constructor(
    public defaults: CreateURLOptions,
    private bundlerInfo: BundlerInfo,
    private gatewayInfo?: GatewayInfo
  ) {}

  static async init(defaults: CreateURLOptions | undefined | null, bundlerInfo: BundlerInfo) {
    const gatewayInfo = defaults?.hostType === 'localhost' ? undefined : await getGatewayAsync();
    return new UrlCreator(defaults || {}, bundlerInfo, gatewayInfo);
  }

  /**
   * Return a URL for the "loading" interstitial page that is used to disambiguate which
   * native runtime to open the dev server with.
   *
   * @param options options for creating the URL
   * @param platform when opening the URL from the CLI to a connected device we can specify the platform as a query parameter, otherwise it will be inferred from the unsafe user agent sniffing.
   *
   * @returns URL like `http://localhost:8081/_expo/loading?platform=ios`
   * @returns URL like `http://localhost:8081/_expo/loading` when no platform is provided.
   */
  public constructLoadingUrl(options: CreateURLOptions, platform: string | null): string {
    const url = new URL('_expo/loading', this.constructUrl({ scheme: 'http', ...options }));
    if (platform) {
      url.search = new URLSearchParams({ platform }).toString();
    }
    const loadingUrl = url.toString();
    debugEvent('loading_url', { url: loadingUrl });
    return loadingUrl;
  }

  /** Create a URI for launching in a native dev client. Returns `null` when no `scheme` can be resolved. */
  public constructDevClientUrl(options?: CreateURLOptions): null | string {
    const protocol = options?.scheme || this.defaults?.scheme;

    if (
      !protocol ||
      // Prohibit the use of http(s) in dev client URIs since they'll never be valid.
      ['http', 'https'].includes(protocol.toLowerCase()) ||
      // Prohibit the use of `_` characters in the protocol, Node will throw an error when parsing these URLs
      protocol.includes('_')
    ) {
      debugEvent('dev_client_url_invalid_protocol', { protocol: protocol ?? '' });
      return null;
    }

    const scheme = options?.forwarded?.protocol ?? 'http';
    const manifestUrl = this.constructUrl({ ...options, scheme });
    const manifestUrlEncoded = encodeURIComponent(manifestUrl);
    const devClientUrl = withDevMenuLaunchParams(`${protocol}://?__expo_url=${manifestUrlEncoded}`);
    debugEvent('dev_client_url', { url: devClientUrl, manifestUrl });
    return devClientUrl;
  }

  /** Create a URL for launching in Expo Go, e.g. `exp://192.168.1.10:8081`. */
  public constructExpoGoUrl(
    options?: Partial<CreateURLOptions> | null,
    scheme: 'exp' | 'exps' = 'exp'
  ): string {
    const url = this.constructUrl({
      ...options,
      scheme: scheme === 'exps' ? 'https' : (options?.forwarded?.protocol ?? 'http'),
    });
    return withDevMenuLaunchParams(url.replace(/^http/, 'exp'));
  }

  /** Create a generic URL. */
  public constructUrl(options?: Partial<CreateURLOptions> | null): string {
    const urlComponents = this.getUrlComponents({
      ...this.defaults,
      ...options,
    });
    const url = joinUrlComponents(urlComponents);
    return url;
  }

  /**
   * Returns whether the URL reaches this dev server: through the host of the proxy or the tunnel URL, or over HTTP
   * on the dev server port at a loopback address, an address of this computer, its host name, or the hostname override.
   * The request headers choose the host of the manifest URLs, so a URL that fails this check can point anywhere.
   * A loopback address reaches this dev server only for a request from this computer. On another device, it is that
   * device.
   */
  public isDevServerUrl(
    url: string,
    { isLoopbackRequest = false }: { isLoopbackRequest?: boolean } = {}
  ): boolean {
    if (!URL.canParse(url)) {
      return false;
    }
    const parsed = new URL(url);
    if (!isLoopbackRequest && isLoopbackHostname(parsed.hostname)) {
      return false;
    }
    // `URL.port` is empty for the default port of the protocol. Compare the tunnel and proxy hosts without the
    // protocol, because a client can reach an HTTPS tunnel or proxy over HTTP.
    const isProxyOrTunnelUrl = [this.bundlerInfo.getProxyUrl?.(), this.bundlerInfo.getTunnelUrl?.()]
      .filter((ownUrl): ownUrl is string => !!ownUrl && URL.canParse(ownUrl))
      .map((ownUrl) => new URL(ownUrl))
      .some((own) => own.hostname === parsed.hostname && own.port === parsed.port);
    if (isProxyOrTunnelUrl) {
      return true;
    }
    if (
      parsed.protocol !== 'http:' ||
      (parsed.port || '80') !== String(this.bundlerInfo.getPort())
    ) {
      return false;
    }
    return getLocalHostnames(this.bundlerInfo.getHostnameOverride?.()).has(parsed.hostname);
  }

  public getDefaultRouteAddress(): string {
    return (this.gatewayInfo ??= getGateway()).address;
  }

  /** URL scheme configured for development-build deep links (e.g. `myapp`). `null` when unset. */
  public getScheme(): string | null {
    return this.defaults?.scheme ?? null;
  }

  /** Get the URL components from the tunnel URL. */
  private getTunnelUrlComponents(options: Pick<CreateURLOptions, 'scheme'>): UrlComponents | null {
    const tunnelUrl = this.bundlerInfo.getTunnelUrl?.();
    if (!tunnelUrl) {
      return null;
    }
    const parsed = new URL(tunnelUrl);
    return {
      port: parsed.port,
      hostname: parsed.hostname,
      protocol:
        parsed.protocol === 'https:' && (options.scheme == null || options.scheme === 'http')
          ? 'https'
          : (options.scheme ?? 'http'),
    };
  }

  private getUrlComponents(options: CreateURLOptions): UrlComponents {
    // Proxy comes first.
    const proxyURL = this.bundlerInfo.getProxyUrl?.();
    if (proxyURL) {
      return getUrlComponentsFromProxyUrl(options, proxyURL);
    }

    // A forwarded request tells us an address the client can reach, which beats anything we can infer
    if (options.forwarded) {
      const authorityComponents = getUrlComponentsFromAuthority(options, options.forwarded);
      if (authorityComponents) {
        return authorityComponents;
      }
    }

    // Ngrok.
    if (options.hostType === 'tunnel') {
      const components = this.getTunnelUrlComponents(options);
      if (components) {
        return components;
      }
      Log.warn('Tunnel URL not found (it might not be ready yet), falling back to LAN URL.');
    } else if (options.hostType === 'localhost' && !options.hostname) {
      options.hostname = 'localhost';
    }

    return {
      hostname: getDefaultHostname(
        options,
        () => this.getDefaultRouteAddress(),
        this.bundlerInfo.getHostnameOverride?.()
      ),
      port: this.bundlerInfo.getPort().toString(),
      protocol: options.scheme ?? 'http',
    };
  }
}

function getUrlComponentsFromAuthority(
  options: Pick<CreateURLOptions, 'scheme'>,
  forwarded: ForwardedRequestInfo
): UrlComponents | null {
  const { authority } = forwarded;
  if (!authority) {
    return null;
  }
  const scheme = options.scheme ?? forwarded.protocol ?? 'http';
  const parsed = new URL(`${scheme}://${forwarded.authority}`);
  return {
    hostname: parsed.hostname,
    port: parsed.port,
    protocol: scheme,
  };
}

function getUrlComponentsFromProxyUrl(
  options: Pick<CreateURLOptions, 'scheme'>,
  url: string
): UrlComponents {
  const parsedProxyUrl = new URL(url);
  let protocol = options.scheme ?? 'http';
  if (parsedProxyUrl.protocol === 'https:') {
    if (protocol === 'http') {
      protocol = 'https';
    }
    if (!parsedProxyUrl.port) {
      parsedProxyUrl.port = '443';
    }
  }
  return {
    port: parsedProxyUrl.port,
    hostname: parsedProxyUrl.hostname,
    protocol,
  };
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);
}

/** Host names in the form of `URL.hostname` that reach this computer. */
function getLocalHostnames(hostnameOverride?: string | null): Set<string> {
  const hostnames = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (hostnameOverride) {
    hostnames.add(hostnameOverride.toLowerCase());
  }
  const hostname = os.hostname().toLowerCase();
  hostnames.add(hostname);
  hostnames.add(hostname.endsWith('.local') ? hostname : `${hostname}.local`);
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const { address, family } of addresses ?? []) {
      hostnames.add(family === 'IPv6' ? `[${address}]` : address);
    }
  }
  return hostnames;
}

const getDefaultHostname = (
  options: CreateURLOptions,
  getGatewayAddress: () => string,
  hostnameOverride?: string | null
) => {
  if (hostnameOverride) {
    return hostnameOverride;
  } else if (options.hostname === 'localhost') {
    // NOTE: We always convert "localhost" as a request to 127.0.0.1,
    // to normalize to an address that's consistent
    return '127.0.0.1';
  } else {
    return options.hostname || getGatewayAddress();
  }
};

function joinUrlComponents({ protocol, hostname, port }: Partial<UrlComponents>): string {
  assert(hostname, 'hostname cannot be inferred.');
  const validProtocol = protocol ? `${protocol}://` : '';

  const url = `${validProtocol}${hostname}`;

  if (port) {
    return url + `:${port}`;
  }

  return url;
}
