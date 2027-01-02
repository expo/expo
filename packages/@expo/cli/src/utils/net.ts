import type { IncomingHttpHeaders } from 'node:http';
import { isIPv4, type Socket } from 'node:net';

const ipv6To4Prefix = '::ffff:';

export const unwrapIpv4MappedAddress = (address: string): string => {
  if (address.toLowerCase().startsWith(ipv6To4Prefix)) {
    const mapped = address.slice(ipv6To4Prefix.length);
    if (isIPv4(mapped)) {
      return mapped;
    }
  }
  return address;
};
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
  if (remoteFamily === 'IPv6') {
    remoteAddress = unwrapIpv4MappedAddress(remoteAddress);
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
  const maybeIp = unwrapIpv4MappedAddress(hostname);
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

export const isLoopbackHostname = (hostname: string): boolean => {
  if (hostname === 'localhost') {
    return true;
  }
  if (hostname[0] === '[' && hostname[hostname.length - 1] === ']') {
    hostname = hostname.slice(1, -1);
  }
  return isLocalHostname(hostname);
};

const getPort = (url: URL): string => url.port || (url.protocol === 'https:' ? '443' : '80');

/** How a client reached this dev server, as reported by the request itself */
export interface ForwardedRequestInfo {
  authority: string | undefined;
  protocol: 'http' | 'https' | undefined;
  viaForwardedHeader: boolean;
}

function splitOutsideQuotes(value: string, separator: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let isQuoted = false;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === '"' && value[index - 1] !== '\\') {
      isQuoted = !isQuoted;
    } else if (char === separator && !isQuoted) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\(.)/g, '$1');
  }
  return trimmed;
}

function parseForwardedHeader(header: string): Record<string, string> {
  const params: Record<string, string> = {};
  const firstElement = splitOutsideQuotes(header, ',')[0] ?? '';
  for (const pair of splitOutsideQuotes(firstElement, ';')) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex > 0) {
      const key = pair.slice(0, separatorIndex).trim().toLowerCase();
      params[key] = unquote(pair.slice(separatorIndex + 1));
    }
  }
  return params;
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  const header = Array.isArray(value) ? value[0] : value;
  return header ? splitOutsideQuotes(header, ',')[0]?.trim() : undefined;
}

function coerceAuthority(
  authority: string | undefined,
  protocol: 'http' | 'https' | undefined
): string | undefined {
  if (!authority) {
    return undefined;
  }
  try {
    return new URL(`${protocol ?? 'http'}://${authority}`).host || undefined;
  } catch {
    return undefined;
  }
}

function coerceProtocol(protocol: string | undefined): 'http' | 'https' | undefined {
  // NOTE(@kitten): We should never receive "exp" or "exps" here, but account for them anyway for completeness
  switch (protocol?.toLowerCase()) {
    case 'http':
    case 'exp':
      return 'http';
    case 'https':
    case 'exps':
      return 'https';
    default:
      return undefined;
  }
}

/**
 * Resolve how the client addressed this dev server from the `Forwarded` (RFC 7239) header, falling
 * back to the `X-Forwarded-Host` and `X-Forwarded-Proto` headers.
 *
 * Returns `null` when the request carries no usable forwarding info.
 */
export const parseForwardedRequestInfo = (
  req: AbstractIncomingMessage
): ForwardedRequestInfo | null => {
  const headers = req.headers ?? {};
  const forwardedStr = firstHeaderValue(headers['forwarded']);
  const forwarded = forwardedStr ? parseForwardedHeader(forwardedStr) : null;
  const protocol = coerceProtocol(
    forwarded?.proto ?? firstHeaderValue(headers['x-forwarded-proto'])
  );
  const forwardedAuthority = coerceAuthority(forwarded?.host, protocol);
  const authority =
    forwardedAuthority ?? coerceAuthority(firstHeaderValue(headers['x-forwarded-host']), protocol);
  return authority || protocol
    ? { authority, protocol, viaForwardedHeader: forwardedAuthority != null }
    : null;
};

export const isOriginMatchingHost = (req: AbstractIncomingMessage): boolean => {
  const originRaw = lastHeader(req.headers.origin);
  const origin = originRaw ? URL.parse(originRaw) : undefined;
  if (!origin || !origin.host) {
    return false;
  } else if (origin.host === req.headers.host) {
    return true;
  }
  const forwarded = parseForwardedRequestInfo(req);
  return origin.host === forwarded?.authority;
};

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
