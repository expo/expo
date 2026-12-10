import type { ExpoConfig } from '@expo/config';

import type { ServerRequest, ServerResponse } from './server.types';
import { isLoopbackHostname, isOriginMatchingHost } from '../../../utils/net';
import { getAllowedOriginHosts } from '../devServerOrigins';

function isSameOriginRequestWithNullOrigin(req: ServerRequest): boolean {
  return req.headers.origin === 'null' && req.headers['sec-fetch-site'] === 'same-origin';
}

export function createCorsMiddleware(exp: ExpoConfig) {
  const allowedHosts = getAllowedOriginHosts(exp);

  // NOTE(@kitten): This checks browser origins, not client access. Metro intentionally serves
  // bundles and source maps to clients that can reach it. Matching Origin to Host allows LAN
  // and custom hostnames, but does not validate DNS or protect against DNS rebinding.
  return (req: ServerRequest, res: ServerResponse, next: (err?: Error) => void) => {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && !isSameOriginRequestWithNullOrigin(req)) {
      const origin = URL.parse(originHeader);
      const isLoopbackOrigin = !!origin && isLoopbackHostname(origin.hostname);
      // Loopback origins can send requests without receiving cross-origin read access.
      if (origin && !isLoopbackOrigin && allowedHosts.includes(origin.host)) {
        res.setHeader('Access-Control-Allow-Origin', originHeader);
      } else if (!origin || (!isLoopbackOrigin && !isOriginMatchingHost(req))) {
        next(
          new Error(
            `Unauthorized request from ${originHeader}. ` +
              'This may happen because of a conflicting browser extension to intercept HTTP requests. ' +
              'Disable browser extensions or use incognito mode and try again.'
          )
        );
        return;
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
      if (key.toLowerCase() !== 'access-control-allow-origin') {
        setHeader(key, ...args);
      }
      return res;
    };
  }
}
