import type { ExpoConfig } from '@expo/config';
import type { IncomingMessage } from 'node:http';

import { isOriginMatchingHost } from '../../utils/net';

const DEFAULT_ALLOWED_ORIGIN_HOSTS = [
  'devtools', // Support local Chrome DevTools `devtools://devtools`
];

export function getAllowedOriginHosts(exp: ExpoConfig): string[] {
  const allowedHosts = [...DEFAULT_ALLOWED_ORIGIN_HOSTS];
  // Support for expo-router API routes
  if (exp.extra?.router?.headOrigin) {
    allowedHosts.push(new URL(exp.extra.router.headOrigin).host);
  }
  if (exp.extra?.router?.origin) {
    allowedHosts.push(new URL(exp.extra.router.origin).host);
  }
  return allowedHosts;
}

// WebSocket upgrades have no CORS response-header check, so loopback origins do not get an exemption.
export function createWebSocketOriginValidator(exp: ExpoConfig): (req: IncomingMessage) => boolean {
  const allowedHosts = getAllowedOriginHosts(exp);
  return (req) => {
    if (typeof req.headers.origin !== 'string') {
      return true;
    }
    const origin = URL.parse(req.headers.origin);
    return !!origin && (isOriginMatchingHost(req) || allowedHosts.includes(origin.host));
  };
}
