import { events, SerializedError } from '2g';
import { type WebSocket, WebSocketServer, type RawData as WebSocketRawData } from 'ws';

import { isLocalRequest, isMatchingOrigin } from '../../../../utils/net';
import { createBroadcaster } from './utils/createSocketBroadcaster';
import { createSocketMap, type SocketId } from './utils/createSocketMap';
import { parseRawMessage, serializeMessage } from './utils/socketMessages';

declare module '2g' {
  interface EventRegistry {
    'command_socket:connected': {
      clientId: string;
      host?: string;
    };
    'command_socket:disconnected': {
      clientId: string;
      error?: SerializedError;
    };
  }
}

type MessageSocketOptions = {
  logger: {
    warn: (message: string) => any;
  };
  serverBaseUrl: string;
};

const CLIENT_BROADCAST_ALLOWED_METHODS = new Set(['reload', 'devMenu']);
const MAX_PENDING_PEER_REQUESTS = 256;

const event = events.debug('command_socket');

/**
 * Client "command" server that dispatches basic commands to connected clients.
 * This basic client to client communication, reload, or open dev menu cli commands.
 */
export function createMessagesSocket(options: MessageSocketOptions) {
  const clients = createSocketMap();
  const broadcast = createBroadcaster(clients.map);
  const pendingRequests: PendingPeerRequests = new Map();

  const server = new WebSocketServer({ noServer: true });

  server.on('connection', (socket, req) => {
    const client = clients.registerSocket(socket);
    const isTrustedClient = isLocalRequest(req) && isMatchingOrigin(req, options.serverBaseUrl);
    const disconnect = () => {
      pendingRequests.delete(client.id);
      for (const [requester, requests] of pendingRequests) {
        for (const [requestId, target] of requests) {
          if (target === client.id) requests.delete(requestId);
        }
        if (!requests.size) pendingRequests.delete(requester);
      }
      client.terminate();
    };

    // Assign the query parameters to the socket, used for `getpeers` requests
    // NOTE(cedric): this looks like a legacy feature, might be able to drop it
    if (req.url) {
      Object.defineProperty(socket, '_upgradeQuery', {
        value: URL.parse(req.url, 'file:')?.search.slice(1) || null,
      });
    }

    event('connected', {
      clientId: client.id,
      host: req.headers.host,
    });

    // Register disconnect handlers
    socket.on('close', () => {
      disconnect();
      event('disconnected', { clientId: client.id });
    });

    socket.on('error', (error) => {
      disconnect();
      event('disconnected', { clientId: client.id, error: event.error(error as Error) });
    });

    // Register message handler
    socket.on(
      'message',
      createClientMessageHandler(
        socket,
        client.id,
        clients,
        broadcast,
        isTrustedClient,
        pendingRequests
      )
    );
  });

  return {
    endpoint: '/message' as const,
    server,
    broadcast: (method: BroadcastMessage['method'], params?: BroadcastMessage['params']) => {
      if (clients.map.size === 0) {
        return options.logger.warn(
          `No apps connected. Sending "${method}" to all React Native apps failed. Make sure your app is running in the simulator or on a phone connected via USB.`
        );
      }

      broadcast(null, serializeMessage({ method, params }));
    },
    getClientCount: () => clients.map.size,
  };
}

function createClientMessageHandler(
  socket: WebSocket,
  clientId: SocketId,
  clients: ReturnType<typeof createSocketMap>,
  broadcast: ReturnType<typeof createBroadcaster>,
  isTrustedClient: boolean,
  pendingRequests: PendingPeerRequests
) {
  function handleServerRequest(message: RequestMessage) {
    // Ignore messages without identifiers, unable to link responses
    if (!message.id) return;

    if (message.method === 'getid') {
      return socket.send(serializeMessage({ id: message.id, result: clientId }));
    }

    if (message.method === 'getpeers') {
      const peers: Record<string, any> = {};
      if (isTrustedClient) {
        clients.map.forEach((peerSocket, peerSocketId) => {
          if (peerSocketId !== clientId) {
            peers[peerSocketId] = '_upgradeQuery' in peerSocket ? peerSocket._upgradeQuery : {};
          }
        });
      }
      return socket.send(serializeMessage({ id: message.id, result: peers }));
    }
  }

  return (data: WebSocketRawData, isBinary: boolean) => {
    const message = parseRawMessage<IncomingClientMessage>(data, isBinary);
    if (!message) return;

    // Handle broadcast messages
    if (messageIsBroadcast(message)) {
      if (!isTrustedClient || !CLIENT_BROADCAST_ALLOWED_METHODS.has(message.method)) {
        return;
      }
      return broadcast(null, data.toString());
    }

    // Handle incoming requests from clients
    if (messageIsRequest(message)) {
      if (message.target === 'server') {
        return handleServerRequest(message);
      } else if (!isTrustedClient) {
        return;
      }

      const target = clients.findSocket(message.target);
      if (!target) return;
      const requestId = message.id || undefined;
      if (requestId !== undefined) {
        if (typeof requestId !== 'string' && typeof requestId !== 'number') return;
        let requests = pendingRequests.get(clientId);
        if (!requests) {
          requests = new Map();
          pendingRequests.set(clientId, requests);
        }
        if (requests.has(requestId)) return;
        if (requests.size >= MAX_PENDING_PEER_REQUESTS) {
          const oldest = requests.keys().next();
          if (!oldest.done) requests.delete(oldest.value);
        }
        requests.set(requestId, message.target);
      }
      return target.send(
        serializeMessage({
          method: message.method,
          params: message.params,
          id: requestId === undefined ? undefined : { requestId, clientId },
        })
      );
    }

    // Handle incoming responses
    if (messageIsResponse(message)) {
      const { clientId: requester, requestId } = message.id;
      const requests = pendingRequests.get(requester);
      if (!requests || requests.get(requestId) !== clientId) return;
      requests.delete(requestId);
      if (!requests.size) pendingRequests.delete(requester);
      return clients.findSocket(requester)?.send(
        serializeMessage({
          id: requestId,
          result: message.result,
          error: message.error,
        })
      );
    }
  };
}

type RequestId = string | number;
type PendingPeerRequests = Map<SocketId, Map<RequestId, SocketId>>;

type MessageId = {
  requestId: RequestId;
  clientId: SocketId;
};

type IncomingClientMessage = BroadcastMessage | RequestMessage | ResponseMessage;

type BroadcastMessage = {
  method: string;
  params?: Record<string, any>;
};

type RequestMessage = {
  method: string;
  params?: Record<string, any>;
  target: string;
  id?: RequestId;
};

type ResponseMessage = {
  result?: any;
  error?: Error;
  id: MessageId;
};

function messageIsBroadcast(message: IncomingClientMessage): message is BroadcastMessage {
  return (
    'method' in message &&
    typeof message.method === 'string' &&
    (!('id' in message) || message.id === undefined) &&
    (!('target' in message) || message.target === undefined)
  );
}

function messageIsRequest(message: IncomingClientMessage): message is RequestMessage {
  return (
    'method' in message &&
    typeof message.method === 'string' &&
    'target' in message &&
    typeof message.target === 'string'
  );
}

function messageIsResponse(message: IncomingClientMessage): message is ResponseMessage {
  return (
    'id' in message &&
    message.id !== null &&
    typeof message.id === 'object' &&
    (typeof message.id.requestId === 'string' || typeof message.id.requestId === 'number') &&
    typeof message.id.clientId === 'string' &&
    (('result' in message && !!message.result) || ('error' in message && !!message.error))
  );
}
