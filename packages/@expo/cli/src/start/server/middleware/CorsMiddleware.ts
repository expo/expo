import type { ExpoConfig } from '@expo/config';

import { parseForwardedRequestInfo } from './resolveForwarded';
import type { ServerRequest, ServerResponse } from './server.types';

/**
 * Normalize a forwarded address to a `host` comparable with an `Origin` header, dropping the port
 * when it's the default for the protocol, as the browser does.
 */
function getForwardedHost(req: ServerRequest): string | null {
  const forwarded = parseForwardedRequestInfo(req);
  if (!forwarded?.authority) {
    return null;
  }
  try {
    return new URL(`${forwarded.protocol ?? 'http'}://${forwarded.authority}`).host;
  } catch {
    return null;
  }
}

const DEFAULT_ALLOWED_CORS_HOSTS = [
  'devtools', // Support local Chrome DevTools `devtools://devtools`
];

/** Check if hostname matches "localhost" exactly, the local IPv6,
 * a local IPV4 in the 127.0.0.0/8 range, or an IPv6-to-4 range
 * (starting with ::ffff: and ending in an IPv4) */
export const _isLocalHostname = (hostname: string) => {
  if (hostname === 'localhost') {
    return true;
  }
  let maybeIp = hostname;
  const ipv6To4Prefix = '::ffff:';
  if (maybeIp.startsWith(ipv6To4Prefix)) {
    maybeIp = maybeIp.slice(ipv6To4Prefix.length);
  }
  if (maybeIp === '::1') {
    return true;
  } else if (/^127(?:\.\d+){3}$/.test(maybeIp)) {
    return maybeIp.split('.').every((part) => {
      const num = parseInt(part, 10);
      return num >= 0 && num <= 255;
    });
  } else {
    return false;
  }
};

function getAllowedCorsHosts(exp: ExpoConfig): string[] {
  const allowedHosts = [...DEFAULT_ALLOWED_CORS_HOSTS];
  // Support for expo-router API routes
  if (exp.extra?.router?.headOrigin) {
    allowedHosts.push(new URL(exp.extra.router.headOrigin).host);
  }
  if (exp.extra?.router?.origin) {
    allowedHosts.push(new URL(exp.extra.router.origin).host);
  }
  return allowedHosts;
}

function parseOrigin(origin: string): URL | null {
  try {
    return new URL(origin);
  } catch {
    return null;
  }
}

function isSameOriginRequestWithNullOrigin(req: ServerRequest): boolean {
  return req.headers.origin === 'null' && req.headers['sec-fetch-site'] === 'same-origin';
}

function getOriginAccess(req: ServerRequest, origin: string, allowedHosts: string[]) {
  const url = parseOrigin(origin);
  if (!url) {
    return { isSameOrigin: false, isLocalhost: false, isConfiguredHost: false };
  }
  const { host, hostname } = url;
  // A forwarded request reaches us with the proxy's address in `Origin` and, depending on the
  // proxy, our own address in `Host`. Both name this dev server, so both count as same-origin.
  const isSameOrigin = host === req.headers.host || host === getForwardedHost(req);
  const isLocalhost = _isLocalHostname(hostname);
  const isConfiguredHost = allowedHosts.includes(host);
  return { isSameOrigin, isLocalhost, isConfiguredHost };
}

/**
 * Creates an `Origin` check for WebSocket upgrades, which skip the middleware stack. It allows
 * the origins that can read dev server responses over HTTP: this dev server and the configured
 * hosts. Other localhost pages pass the CORS middleware, but the browser blocks them from reading
 * the response. Browsers do not block WebSocket messages, so those pages are rejected here.
 * Requests without an `Origin` header pass.
 */
export function createWebSocketOriginValidator(exp: ExpoConfig): (req: ServerRequest) => boolean {
  const allowedHosts = getAllowedCorsHosts(exp);
  return (req) => {
    if (typeof req.headers.origin !== 'string') {
      return true;
    }
    const { isSameOrigin, isConfiguredHost } = getOriginAccess(
      req,
      req.headers.origin,
      allowedHosts
    );
    return isSameOrigin || isConfiguredHost;
  };
}

export function createCorsMiddleware(exp: ExpoConfig) {
  const allowedHosts = getAllowedCorsHosts(exp);

  return (req: ServerRequest, res: ServerResponse, next: (err?: Error) => void) => {
    if (typeof req.headers.origin === 'string' && !isSameOriginRequestWithNullOrigin(req)) {
      const { isSameOrigin, isLocalhost, isConfiguredHost } = getOriginAccess(
        req,
        req.headers.origin,
        allowedHosts
      );
      const isAllowedHost = isConfiguredHost || isLocalhost;
      if (!isSameOrigin && !isAllowedHost) {
        next(
          new Error(
            `Unauthorized request from ${req.headers.origin}. ` +
              'This may happen because of a conflicting browser extension to intercept HTTP requests. ' +
              'Disable browser extensions or use incognito mode and try again.'
          )
        );
        return;
      } else if (!isLocalhost && isAllowedHost) {
        // Skipped for localhost to only allow requests from this dev-sever and not escalate
        // the cross-origin resource sharing that's allowed beyond the browser's defaults
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      }

      maybePreventMetroResetCorsHeader(req, res);
    }

    // Block MIME-type sniffing.
    res.setHeader('X-Content-Type-Options', 'nosniff');

    next();
  };
}

// When accessing source maps,
// metro will overwrite the `Access-Control-Allow-Origin` header with hardcoded `devtools://devtools` value.
// https://github.com/facebook/metro/blob/a7f8955e6d2424b0d5f73d4bcdaf22560e1d5f27/packages/metro/src/Server.js#L540
// This is a workaround to prevent this behavior.
function maybePreventMetroResetCorsHeader(req: ServerRequest, res: ServerResponse) {
  const pathname = req.url ? new URL(req.url, `http://${req.headers.host}`).pathname : '';
  if (pathname.endsWith('.map')) {
    const setHeader = res.setHeader.bind(res);
    res.setHeader = (key, ...args) => {
      if (key !== 'Access-Control-Allow-Origin') {
        setHeader(key, ...args);
      }
      return res;
    };
  }
}
