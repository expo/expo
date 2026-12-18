import crypto from 'node:crypto';

import { readDevServerInfo } from '../start/project/devServerInfo';

const LEASE_MS = 30_000;
const RENEW_INTERVAL_MS = 10_000;
const BEGIN_TIMEOUT_MS = 2_000;
// The dev server answers `end` once it has sent the update, which includes bundling it.
const END_TIMEOUT_MS = 10_000;

/**
 * Runs `action` inside a transaction of the project's running dev server, so Fast Refresh sends
 * one update when the action is done. Runs `action` alone when no dev server accepts transactions.
 */
export async function withDevServerTransactionAsync<T>(
  projectRoot: string,
  label: string,
  action: () => Promise<T>
): Promise<T> {
  const url = readDevServerInfo(projectRoot)?.url;
  if (!url) {
    return action();
  }

  const id = crypto.randomUUID();
  const post = async (
    command: 'begin' | 'end',
    body: object,
    timeoutMs: number
  ): Promise<{ id?: unknown } | null> => {
    try {
      const response = await fetch(new URL(`/_expo/transaction/${command}`, url), {
        method: 'POST',
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return await response.json();
    } catch {
      return null;
    }
  };
  const renewLease = () =>
    post('begin', { id, label, agent: 'Expo CLI', ttlMs: LEASE_MS }, BEGIN_TIMEOUT_MS);

  // A dev server without transactions answers unknown paths with its manifest.
  const lease = await renewLease();
  if (lease?.id !== id) {
    return action();
  }

  const renewal = setInterval(renewLease, RENEW_INTERVAL_MS);
  try {
    return await action();
  } finally {
    clearInterval(renewal);
    await post('end', { id }, END_TIMEOUT_MS);
  }
}
