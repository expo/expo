import type { IncomingMessage } from 'node:http';
import { format as prettyFormat, plugins as prettyPlugins } from 'pretty-format';
import { WebSocketServer } from 'ws';

import type { createMessagesSocket } from './createMessageSocket';
import { createBroadcaster } from './utils/createSocketBroadcaster';
import { createSocketMap } from './utils/createSocketMap';
import {
  isAllowedClientBroadcastMethod,
  parseRawMessage,
  serializeMessage,
} from './utils/socketMessages';
import { isLocalRequest, isMatchingOrigin } from '../../../../utils/net';

const debug = require('debug')('expo:metro:devserver:eventsSocket') as typeof console.log;

type EventsSocketOptions = {
  /** The message endpoint broadcaster, used to relay commands from Metro */
  broadcast: ReturnType<typeof createMessagesSocket>['broadcast'];
  isAllowedOrigin: (request: IncomingMessage) => boolean;
  serverBaseUrl: string;
};

/**
 * Metro events server that dispatches events to local clients.
 * This includes logs, errors, bundling progression, etc.
 */
export function createEventsSocket(options: EventsSocketOptions) {
  const clients = createSocketMap();
  const broadcast = createBroadcaster(clients.map);

  const server = new WebSocketServer({
    noServer: true,
    verifyClient: ({ req }, callback) => callback(options.isAllowedOrigin(req), 403),
  });

  server.on('connection', (socket, req) => {
    const isTrustedClient = isLocalRequest(req) && isMatchingOrigin(req, options.serverBaseUrl);
    if (!isTrustedClient) {
      socket.on('error', () => socket.terminate());
      return;
    }
    const client = clients.registerSocket(socket);

    // Register disconnect handlers
    socket.on('close', client.terminate);
    socket.on('error', client.terminate);
    // Register message handler
    socket.on('message', (data, isBinary) => {
      const message = parseRawMessage<Command>(data, isBinary);
      if (!message) return;

      if (message.type === 'command') {
        if (isAllowedClientBroadcastMethod(message.command)) {
          options.broadcast(message.command, message.params);
        }
      } else {
        debug(`Received unknown message type: ${message.type}`);
      }
    });
  });

  return {
    endpoint: '/events' as const,
    server,
    reportMetroEvent: (event: any) => {
      // Avoid serializing data if there are no clients
      if (!clients.map.size) {
        return;
      }

      return broadcast(null, serializeMetroEvent(event));
    },
  };
}

type Command = {
  type: 'command';
  command: string;
  params?: any;
};

function serializeMetroEvent(message: any): string {
  // Some types reported by Metro are not serializable
  if (message && message.error && message.error instanceof Error) {
    return serializeMessage({
      ...message,
      error: prettyFormat(message.error, {
        escapeString: true,
        highlight: true,
        maxDepth: 3,
        min: true,
      }),
    });
  }

  if (message && message.type === 'client_log') {
    return serializeMessage({
      ...message,
      data: message.data.map((item: any) =>
        typeof item === 'string'
          ? item
          : prettyFormat(item, {
              escapeString: true,
              highlight: true,
              maxDepth: 3,
              min: true,
              plugins: [prettyPlugins.ReactElement],
            })
      ),
    });
  }

  return serializeMessage(message);
}
