import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export function createDevToolsPluginWebsocketEndpoint({
  isAllowedOrigin,
}: {
  isAllowedOrigin: (request: IncomingMessage) => boolean;
}): Record<string, WebSocketServer> {
  const wss = new WebSocketServer({
    noServer: true,
    verifyClient: ({ req }, callback) => callback(isAllowedOrigin(req), 403),
  });

  wss.on('connection', (ws) => {
    ws.on('message', (message, isBinary) => {
      // Broadcast the received message to all other connected clients
      wss.clients.forEach((client) => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(message, { binary: isBinary });
        }
      });
    });
  });

  return { '/expo-dev-plugins/broadcast': wss };
}
