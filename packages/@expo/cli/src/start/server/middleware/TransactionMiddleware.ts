import { isLocalSocket, isMatchingOrigin } from '../../../utils/net';
import type { MetroTransactions } from '../metro/MetroTransactions';
import { ExpoMiddleware } from './ExpoMiddleware';
import { parseForwardedRequestInfo } from './resolveForwarded';
import type { ServerNext, ServerRequest, ServerResponse } from './server.types';

const BEGIN_PATH = '/_expo/transaction/begin';
const END_PATH = '/_expo/transaction/end';
const FLUSH_PATH = '/_expo/transaction/flush';
const MAX_AGENT_LENGTH = 20;

interface TransactionMiddlewareOptions {
  transactions: MetroTransactions;
  serverBaseUrl: string;
}

type BeginInput = Parameters<MetroTransactions['begin']>[0];

async function readJsonBody(req: ServerRequest): Promise<Record<string, unknown>> {
  let rawBody = '';
  for await (const chunk of req) {
    rawBody += chunk.toString();
  }
  const body: unknown = rawBody ? JSON.parse(rawBody) : {};
  if (typeof body !== 'object' || body == null) {
    throw new Error('Expected object');
  }
  return body as Record<string, unknown>;
}

function parseBeginInput({ id, ttlMs, label, agent }: Record<string, unknown>): BeginInput {
  if (id !== undefined && (typeof id !== 'string' || !id)) {
    throw new Error('Expected "id" in body to be a non-empty string');
  }
  if (ttlMs !== undefined && (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs))) {
    throw new Error('Expected "ttlMs" in body to be a number');
  }
  if (label !== undefined && typeof label !== 'string') {
    throw new Error('Expected "label" in body to be a string');
  }
  if (
    agent !== undefined &&
    (typeof agent !== 'string' || !agent || agent.length > MAX_AGENT_LENGTH)
  ) {
    throw new Error(
      `Expected "agent" in body to be a string of 1 to ${MAX_AGENT_LENGTH} characters`
    );
  }
  return { id, ttlMs, label, agent };
}

function parseEndInput({ id }: Record<string, unknown>): string {
  if (typeof id !== 'string') {
    throw new Error('Expected "id" in body to be a string');
  }
  return id;
}

/**
 * Middleware for holding Fast Refresh while a tool changes the project. It serves `POST`
 * requests from this device only.
 *
 * - `/_expo/transaction/begin` with an optional `{ id, ttlMs, label, agent }` returns
 *   `{ id, expiresAt }`. Beginning again with the same `id` renews the lease. The app's banner
 *   names `agent`, of at most 20 characters, as the one making changes.
 * - `/_expo/transaction/end` with `{ id }` responds once held updates were sent, or at once
 *   while another transaction is open.
 * - `/_expo/transaction/flush` sends held updates and keeps transactions open.
 *
 * `end` and `flush` respond with `{ open, flushedGraphs, errors }`, where `errors` lists the
 * bundling errors of the updated graphs.
 */
export class TransactionMiddleware extends ExpoMiddleware {
  constructor(
    projectRoot: string,
    private options: TransactionMiddlewareOptions
  ) {
    super(projectRoot, [BEGIN_PATH, END_PATH, FLUSH_PATH]);
  }

  async handleRequestAsync(req: ServerRequest, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end('Method Not Allowed');
      return;
    }
    if (!this.isSameDeviceRequest(req)) {
      res.statusCode = 403;
      res.end('Forbidden: Transactions are restricted to requests from the dev server device');
      return;
    }

    const { transactions } = this.options;
    let result: unknown;
    try {
      const body = await readJsonBody(req);
      switch (URL.parse(req.url!, 'file:')?.pathname) {
        case BEGIN_PATH:
          result = transactions.begin(parseBeginInput(body));
          break;
        case END_PATH:
          result = await transactions.end(parseEndInput(body));
          break;
        default:
          result = await transactions.flush();
      }
    } catch (error) {
      res.statusCode = 400;
      res.end(`Bad Request: ${(error as Error).message}`);
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result));
  }

  private isSameDeviceRequest(req: ServerRequest): boolean {
    return (
      isLocalSocket(req.socket) &&
      parseForwardedRequestInfo(req) == null &&
      isMatchingOrigin(req, this.options.serverBaseUrl)
    );
  }
}

/**
 * Middleware that sends held updates before the dev server builds a full bundle, so an app that
 * reloads during a transaction loads the code on disk.
 */
export function createReloadFlushMiddleware(transactions: MetroTransactions) {
  return (req: ServerRequest, _res: ServerResponse, next: ServerNext): void => {
    const url = URL.parse(req.url ?? '', 'file:');
    const isFullBundle =
      url?.pathname.endsWith('.bundle') && url.searchParams.get('modulesOnly') !== 'true';
    if (isFullBundle) {
      transactions.flush().finally(() => next());
    } else {
      next();
    }
  };
}
