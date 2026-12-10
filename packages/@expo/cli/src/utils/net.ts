import type { IncomingHttpHeaders } from 'node:http';
import type { Socket } from 'node:net';

const ipv6To4Prefix = '::ffff:';
const nonLocalSocketMarker = Symbol.for('expo.nonLocalSocket');

interface MaybeLocalSocket extends Socket {
  [nonLocalSocketMarker]?: boolean;
}

interface AbstractIncomingMessage {
  headers: IncomingHttpHeaders | Record<string, string | string[]>;
  socket?: MaybeLocalSocket;
}

const isLocalSocket = (socket: AbstractIncomingMessage['socket']): boolean => {
  if (!socket || socket[nonLocalSocketMarker]) {
    return false;
  }
  let { localAddress, remoteAddress, remoteFamily } = socket;
  const isLoopbackRequest = localAddress && localAddress === remoteAddress;
  if (isLoopbackRequest) {
    return true;
  } else if (!remoteAddress || !remoteFamily) {
    socket[nonLocalSocketMarker] = true;
    return false;
  }
  if (remoteFamily === 'IPv6' && remoteAddress.startsWith(ipv6To4Prefix)) {
    remoteAddress = remoteAddress.slice(ipv6To4Prefix.length);
  }
  if (remoteAddress === '::1' || remoteAddress.startsWith('127.')) {
    return true;
  } else {
    socket[nonLocalSocketMarker] = true;
    return false;
  }
};

const lastHeader = (value: string | string[] | undefined): string | undefined =>
  (Array.isArray(value) ? value.findLast((value) => value.trim())?.trim() : value?.trim()) ||
  undefined;

const splitHeader = (value: string | string[] | undefined): string[] => {
  const values = typeof value === 'string' ? [value] : (value ?? []);
  return values.flatMap((field) => field.split(',').map((entry) => entry.trim()));
};

const hasForwardingHeader = (req: AbstractIncomingMessage): boolean => {
  const proto = lastHeader(req.headers['x-forwarded-proto']);
  if (proto) {
    return true;
  }
  const host = lastHeader(req.headers['x-forwarded-host']);
  if (host && !isLoopbackHostname(host)) {
    return true;
  }
  const forwardedFor = splitHeader(req.headers['x-forwarded-for']);
  if (forwardedFor.some((host) => host && !isLoopbackHostname(host))) {
    return true;
  }
  const forwarded = req.headers['forwarded'];
  const fields = typeof forwarded === 'string' ? [forwarded] : (forwarded ?? []);
  if (fields.some((field) => /for=|proto=|host=/i.test(field))) {
    return true;
  }
  return false;
};

export const isLocalRequest = (req: AbstractIncomingMessage) => {
  const socket = req.socket;
  if (!socket) {
    return false;
  } else if (socket[nonLocalSocketMarker] || !isLocalSocket(socket) || hasForwardingHeader(req)) {
    socket[nonLocalSocketMarker] = true;
    return false;
  } else {
    return true;
  }
};

const isLocalHostname = (hostname: string) => {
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

const isLoopbackHostname = (hostname: string): boolean => {
  if (hostname === 'localhost') {
    return true;
  }
  if (hostname[0] === '[' && hostname[hostname.length - 1] === ']') {
    hostname = hostname.slice(1, -1);
  }
  return isLocalHostname(hostname);
};

const getPort = (url: URL): string => url.port || (url.protocol === 'https:' ? '443' : '80');

export const isMatchingOrigin = (
  request: AbstractIncomingMessage,
  serverBaseUrl: string
): boolean => {
  // NOTE(@kitten): The browser will always send an origin header for websocket upgrade connections
  if (!request.headers.origin) {
    return true;
  }
  let actual: URL;
  try {
    actual = new URL(`${request.headers.origin}`);
  } catch {
    return false;
  }
  const expected = new URL(serverBaseUrl);
  return (
    actual.host === expected.host ||
    (getPort(actual) === getPort(expected) &&
      isLoopbackHostname(actual.hostname) &&
      isLoopbackHostname(expected.hostname))
  );
};

const DEV_CALL_THROTTLE_MS = 2_000;
let lastRemoteDevCallAt = 0;

/** Process-wide throttle. Returns `true` if another call fired within the cooldown window. */
export const shouldThrottleRemoteDevCall = (): boolean => {
  const now = Date.now();
  if (now - lastRemoteDevCallAt < DEV_CALL_THROTTLE_MS) {
    return true;
  }
  lastRemoteDevCallAt = now;
  return false;
};
