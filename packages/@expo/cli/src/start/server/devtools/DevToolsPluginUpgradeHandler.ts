import { STATUS_CODES, type IncomingMessage } from 'node:http';
import { type Duplex, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { WebSocketServer } from 'ws';

import { debugEvent } from '../devtoolsEvents';
import type DevToolsPluginManager from './DevToolsPluginManager';
import { DevToolsPluginEndpoint } from './DevToolsPluginManager';
import { parsePluginName } from './DevToolsPluginServerHelpers';
import {
  attachWebSocketHooks,
  convertUpgradeRequest,
  createUpgradeRequestContext,
  getUpgradeHooks,
} from './DevToolsPluginSocketHelpers';

type DevToolsPluginUpgradeHandler = (
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer
) => Promise<boolean>;

/**
 * Creates the dynamic WebSocket upgrade dispatcher for DevTools plugins. Upgrade requests under
 * `/_expo/plugins/<name>/...` that no statically mounted endpoint claimed are routed to the
 * plugin's fetch request handler with an upgradeable context. The handler commits the handshake
 * by returning `context.upgrade(hooks)`, rejects it by returning a plain `Response`, or declines
 * by returning `null`/`undefined` (the returned `upgradeHandler` resolves to `false` and the
 * caller destroys the socket). Upgrades from an `Origin` that `isAllowedOrigin` rejects get a
 * `403` response, and the plugin handler does not run.
 *
 * All connections share one `ws` server in `noServer` mode, returned as `dummyUpgradeEndpoint`
 * for the caller to merge into the dev server's `websocketEndpoints`, so it is closed (and its
 * clients terminated) on dev server shutdown.
 */
export function createDevToolsPluginUpgradeHandler(
  pluginManager: DevToolsPluginManager,
  { isAllowedOrigin }: { isAllowedOrigin: (request: IncomingMessage) => boolean }
): {
  upgradeHandler: DevToolsPluginUpgradeHandler;
  dummyUpgradeEndpoint: Record<string, WebSocketServer>;
} {
  const webSocketServer = new WebSocketServer({ noServer: true });

  const upgradeHandler: DevToolsPluginUpgradeHandler = async (request, socket, head) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (!pathname.startsWith(`${DevToolsPluginEndpoint}/`)) {
      return false;
    }

    // Node removes its socket `error` listener before it emits `upgrade`, and `ws` adds one only in
    // `handleUpgrade`. Without this listener, a client reset during the awaits below crashes the
    // dev server.
    const onSocketError = () => socket.destroy();
    socket.on('error', onSocketError);

    if (!isAllowedOrigin(request)) {
      await writeResponseToSocket(
        socket,
        new Response(
          `Unauthorized WebSocket upgrade request from ${request.headers.origin}. ` +
            'DevTools plugin WebSockets accept connections only from pages served by this dev server. ' +
            'Open the plugin page from the dev server URL. If you did, a browser extension may have changed the request; ' +
            'disable browser extensions or use incognito mode and try again.',
          { status: 403, headers: { 'Content-Type': 'text/plain' } }
        )
      );
      return true;
    }

    const pluginName = parsePluginName(pathname.substring(DevToolsPluginEndpoint.length + 1));
    const plugin = await pluginManager.queryPluginAsync(pluginName);
    if (!plugin || plugin.serverEntryPoint == null) {
      return false;
    }

    const pathInPluginRoot =
      pathname.substring(DevToolsPluginEndpoint.length + pluginName.length + 1) || '/';
    let upgradeRequest: Request;
    try {
      upgradeRequest = convertUpgradeRequest(request, pathInPluginRoot);
    } catch {
      await writeResponseToSocket(
        socket,
        new Response(
          `The WebSocket upgrade request to the DevTools plugin "${plugin.packageName}" has an invalid URL or Host header ` +
            `(${request.headers.host}), so it cannot be passed to the plugin. Check the URL that the client connects to.`,
          { status: 400, headers: { 'Content-Type': 'text/plain' } }
        )
      );
      return true;
    }

    let response: Response | null | undefined;
    try {
      const handler = await plugin.getRequestHandlerAsync();
      response = await handler?.(upgradeRequest, createUpgradeRequestContext());
    } catch (error: any) {
      debugEvent('plugin_upgrade_failed', { error: debugEvent.error(error as Error) });
      response = new Response(
        `The DevTools plugin "${plugin.packageName}" failed to handle the WebSocket upgrade to "${pathInPluginRoot}": ` +
          `${error?.message ?? error}. This is likely a bug in the plugin's server entry point ` +
          `(${plugin.serverEntryPoint}); report it to the plugin author.`,
        { status: 500, headers: { 'Content-Type': 'text/plain' } }
      );
    }

    if (socket.destroyed) {
      return true;
    }
    if (response == null) {
      return false;
    }

    const hooks = getUpgradeHooks(response);
    if (!hooks) {
      // A plain response rejects the upgrade and is written back over the raw socket.
      await writeResponseToSocket(socket, response);
      return true;
    }

    const onHeaders = (headers: string[], headersRequest: IncomingMessage) => {
      if (headersRequest !== request) {
        return;
      }
      for (const [name, value] of response.headers) {
        headers.push(`${name}: ${value}`);
      }
    };
    socket.off('error', onSocketError);
    webSocketServer.on('headers', onHeaders);
    try {
      webSocketServer.handleUpgrade(request, socket, head, (ws) => {
        attachWebSocketHooks(ws, hooks);
      });
    } finally {
      webSocketServer.off('headers', onHeaders);
    }
    return true;
  };

  return {
    upgradeHandler,
    dummyUpgradeEndpoint: {
      // The key with no leading slash will never match, ensuring no conflicts with exact-path endpoints.
      // https://github.com/expo/expo/blob/8bf7d23a090d2d9f7affbefb7d7c983d53cd2735/packages/%40expo/cli/src/start/server/metro/runServer-fork.ts#L183
      // We add the server to ensure automatic close handling.
      '__/expo-dev-plugins/upgrade': webSocketServer,
    },
  };
}

/**
 * Writes a fetch API `Response` as a raw HTTP/1.1 response onto an upgrade socket, then closes it.
 * The body is streamed, so a long-running body (such as server-sent events) is not buffered.
 */
async function writeResponseToSocket(socket: Duplex, response: Response): Promise<void> {
  const statusText = response.statusText || STATUS_CODES[response.status] || '';
  const headers = new Headers(response.headers);
  // The streamed body has no known length, so closing the connection marks its end.
  headers.set('connection', 'close');

  let head = `HTTP/1.1 ${response.status} ${statusText}\r\n`;
  for (const [name, value] of headers) {
    head += `${name}: ${value}\r\n`;
  }
  socket.write(head + '\r\n');
  // Read and drop client data, so the socket closes when the client disconnects. Otherwise the
  // half-open socket, or an idle body, stays open until the next write.
  socket.on('end', () => socket.destroy());
  socket.resume();
  if (!response.body) {
    socket.end();
    return;
  }
  try {
    await pipeline(Readable.fromWeb(response.body as ReadableStream), socket);
  } catch (error) {
    debugEvent('plugin_upgrade_failed', { error: debugEvent.error(error as Error) });
  }
}
