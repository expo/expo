import chalk from 'chalk';
import type { NextHandleFunction } from 'connect';
import type { IncomingMessage, ServerResponse } from 'http';
import { isIPv4, isIPv6 } from 'node:net';
import { URL } from 'url';

import { isMatchingOrigin, shouldThrottleRemoteDevCall } from '../../../../utils/net';
import { openJsInspector, queryInspectorAppAsync } from './JsInspector';

interface JsInspectorMiddlewareOptions {
  serverBaseUrl: string;
}

/**
 * Create a middleware that handles new requests to open the debugger from the dev menu.
 * @todo(cedric): delete this middleware once we fully swap over to the new React Native JS Inspector.
 */
export function createJsInspectorMiddleware({
  serverBaseUrl,
}: JsInspectorMiddlewareOptions): NextHandleFunction {
  return async function (req: IncomingMessage, res: ServerResponse, next: (err?: Error) => void) {
    if (!isMatchingOrigin(req, serverBaseUrl)) {
      res.writeHead(403).end();
      return;
    }

    // `req.url` may be absolute-form (HTTP/1.1) — only take search params from it.
    const { searchParams } = new URL(req.url ?? '/', serverBaseUrl);
    const appId = searchParams.get('appId') || searchParams.get('applicationId');
    if (!appId) {
      res.writeHead(400).end('Missing application identifier ("?appId=...")');
      return;
    }

    const metroOrigin = getMetroOrigin(req);

    let app;
    try {
      app = await queryInspectorAppAsync(metroOrigin, appId);
    } catch (error: any) {
      console.error(
        chalk.red('Error querying JS inspector targets: ' + (error?.message ?? 'Unknown error'))
      );
      res.writeHead(500).end();
      return;
    }
    if (!app) {
      res.writeHead(404).end('Unable to find inspector target from @react-native/dev-middleware');
      console.warn(
        chalk.yellow(
          'No compatible apps connected. JavaScript Debugging can only be used with the Hermes engine.'
        )
      );
      return;
    }

    if (req.method === 'GET') {
      const data = JSON.stringify(app);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=UTF-8',
        'Cache-Control': 'no-cache',
        'Content-Length': Buffer.byteLength(data, 'utf8').toString(),
      });
      res.end(data);
    } else if (req.method === 'POST' || req.method === 'PUT') {
      if (shouldThrottleRemoteDevCall()) {
        res.writeHead(429).end();
        return;
      }
      try {
        await openJsInspector(metroOrigin, app);
      } catch (error: any) {
        // abort(Error: Command failed: osascript -e POSIX path of (path to application "google chrome")
        // 15:50: execution error: Google Chrome got an error: Application isn’t running. (-600)

        console.error(
          chalk.red('Error launching JS inspector: ' + (error?.message ?? 'Unknown error occurred'))
        );
        res.writeHead(500);
        res.end();
        return;
      }
      res.end();
    } else {
      res.writeHead(405);
    }
  };
}

const IPV4_MAPPED_IPV6_PREFIX = '::ffff:';

function getMetroOrigin(req: IncomingMessage): string {
  const { localAddress, localPort } = req.socket;
  const protocol = 'encrypted' in req.socket && req.socket.encrypted ? 'https:' : 'http:';

  let address = localAddress!;
  if (address.toLowerCase().startsWith(IPV4_MAPPED_IPV6_PREFIX)) {
    const mapped = address.slice(IPV4_MAPPED_IPV6_PREFIX.length);
    if (isIPv4(mapped)) {
      address = mapped;
    }
  }

  // @react-native/dev-middleware allows `localhost` and `127.0.0.1` debugger origins
  // but rejects `[::1]` with 401. Use `localhost` for IPv6 loopback so both dual-stack
  // and IPv6-only listeners are reachable and accepted.
  const hostname = address === '::1' ? 'localhost' : isIPv6(address) ? `[${address}]` : address;
  return new URL(`${protocol}//${hostname}:${localPort}`).origin;
}
