import type DeltaBundler from '@expo/metro/metro/DeltaBundler';
import type MetroHmrServer from '@expo/metro/metro/HmrServer';
import type { Client as MetroHmrClient } from '@expo/metro/metro/HmrServer';
import type IncrementalBundler from '@expo/metro/metro/IncrementalBundler';
import crypto from 'node:crypto';

import { Log } from '../../../log';
import { event } from './hmrEvents';

// Metro types this listener without parameters, but DeltaCalculator calls it with a change event.
type GraphChangeListener = (changeEvent?: unknown) => Promise<void>;

const DEFAULT_TTL_MS = 60_000;
const MAX_TTL_MS = 600_000;
const SETTLE_QUIET_MS = 250;
const SETTLE_MAX_MS = 5_000;

export interface TransactionLease {
  id: string;
  expiresAt: number;
}

export interface BundlingError {
  type: string;
  message: string;
}

export interface TransactionFlushResult {
  open: number;
  // `null` while another transaction keeps changes held.
  flushedGraphs: number | null;
  errors: BundlingError[];
}

interface Lease {
  readonly label: string | undefined;
  readonly agent: string | undefined;
  readonly expiry: ReturnType<typeof setTimeout>;
}

interface Flushed {
  readonly graphs: number;
  readonly errors: BundlingError[];
}

interface Settlement {
  readonly deadline: number;
  readonly done: Promise<Flushed | null>;
  readonly resolve: (flushed: Flushed | null) => void;
  quietTimer: ReturnType<typeof setTimeout>;
  isForced: boolean;
}

interface MetroTransactionsOptions {
  // `agent` is the one name the open transactions were begun with, if they agree on one.
  onPause?: (holders: { labels: string[]; agent: string | undefined }) => void;
  onResume?: () => void;
}

/**
 * Holds Metro's graph change notifications, which drive Fast Refresh, while a transaction is open.
 * When the last transaction ends and file changes go quiet, each graph is notified once.
 *
 * A graph with Fast Refresh clients also stays at its last delivered revision while changes are
 * held, so a bundle, source map or symbolication request cannot take the changes that those
 * clients still wait for.
 */
export class MetroTransactions {
  private readonly leases = new Map<string, Lease>();
  private readonly heldChanges = new Map<GraphChangeListener, unknown>();
  private readonly listenerCounts = new Map<object, number>();
  private readonly errorCollectors = new Set<BundlingError[]>();
  private settlement: Settlement | null = null;
  private deliveries = 0;

  constructor(private readonly options: MetroTransactionsOptions = {}) {}

  gateGraphListeners(deltaBundler: DeltaBundler): void {
    const listen = deltaBundler.listen.bind(deltaBundler);
    deltaBundler.listen = (graph, callback) => {
      const listener = callback as GraphChangeListener;
      const gatedListener: GraphChangeListener = async (changeEvent) => {
        if (this.isHolding) {
          this.hold(listener, changeEvent);
        } else {
          await listener(changeEvent);
        }
      };
      const unlisten = listen(graph, gatedListener);
      this.listenerCounts.set(graph, (this.listenerCounts.get(graph) ?? 0) + 1);
      return () => {
        this.heldChanges.delete(listener);
        const count = (this.listenerCounts.get(graph) ?? 1) - 1;
        if (count > 0) {
          this.listenerCounts.set(graph, count);
        } else {
          this.listenerCounts.delete(graph);
        }
        unlisten();
      };
    };
  }

  gateGraphUpdates(bundler: IncrementalBundler): void {
    const updateGraph = bundler.updateGraph.bind(bundler);
    bundler.updateGraph = async (revision, reset) => {
      const hasListeners = this.listenerCounts.has(revision.graph);
      if (this.isHolding && this.deliveries === 0 && !reset && hasListeners) {
        return {
          revision,
          delta: { added: new Map(), modified: new Map(), deleted: new Set(), reset: false },
        };
      }
      return updateGraph(revision, reset);
    };
  }

  collectBundlingErrors(hmrServer: MetroHmrServer<MetroHmrClient>): void {
    const prepareMessage = hmrServer._prepareMessage.bind(hmrServer);
    hmrServer._prepareMessage = async (...args) => {
      const message = await prepareMessage(...args);
      if (message.type === 'error') {
        const { type, message: errorMessage } = message.body;
        for (const errors of this.errorCollectors) {
          errors.push({ type, message: errorMessage });
        }
      }
      return message;
    };
  }

  begin({
    id = crypto.randomUUID(),
    ttlMs = DEFAULT_TTL_MS,
    label,
    agent,
  }: { id?: string; ttlMs?: number; label?: string; agent?: string } = {}): TransactionLease {
    const leaseMs = Math.min(Math.max(ttlMs, 0), MAX_TTL_MS);
    const expiry = setTimeout(() => {
      Log.warn(
        `A dev server transaction${label ? ` (${label})` : ''} was not ended within ${leaseMs / 1000}s, so Fast Refresh has resumed. End each transaction with a POST to /_expo/transaction/end, or begin it again with the same "id" to renew it.`
      );
      this.release(id);
    }, leaseMs);
    clearTimeout(this.leases.get(id)?.expiry);
    this.leases.set(id, { label, agent, expiry });
    if (this.settlement && !this.settlement.isForced) {
      this.cancelSettlement(this.settlement);
    }
    event('transaction_begin', { id, label: label ?? null, ttl: leaseMs });
    return { id, expiresAt: Date.now() + leaseMs };
  }

  async end(id: string): Promise<TransactionFlushResult> {
    this.release(id);
    if (this.leases.size > 0) {
      return this.toResult(null);
    }
    return this.toResult(this.settlement ? await this.settlement.done : { graphs: 0, errors: [] });
  }

  async flush(): Promise<TransactionFlushResult> {
    if (!this.isHolding) {
      return this.toResult({ graphs: 0, errors: [] });
    }
    const settlement = this.settlement ?? this.settle();
    settlement.isForced = true;
    return this.toResult(await settlement.done);
  }

  private get isHolding(): boolean {
    return this.leases.size > 0 || this.settlement != null;
  }

  private toResult(flushed: Flushed | null): TransactionFlushResult {
    return {
      open: this.leases.size,
      flushedGraphs: flushed?.graphs ?? null,
      errors: flushed?.errors ?? [],
    };
  }

  private hold(listener: GraphChangeListener, changeEvent: unknown): void {
    if (this.heldChanges.size === 0) {
      const leases = [...this.leases.values()];
      const agents = new Set(leases.flatMap(({ agent }) => agent ?? []));
      this.options.onPause?.({
        labels: leases.flatMap(({ label }) => label ?? []),
        agent: agents.size === 1 ? [...agents][0] : undefined,
      });
    }
    this.heldChanges.set(listener, changeEvent);
    if (this.settlement) {
      this.restartQuietTimer(this.settlement);
    }
  }

  private release(id: string): void {
    const lease = this.leases.get(id);
    if (lease == null) {
      return;
    }
    clearTimeout(lease.expiry);
    this.leases.delete(id);
    event('transaction_end', { id, open: this.leases.size });
    if (this.leases.size === 0 && !this.settlement) {
      this.settle();
    }
  }

  private settle(): Settlement {
    let resolve!: Settlement['resolve'];
    const done = new Promise<Flushed | null>((_resolve) => {
      resolve = _resolve;
    });
    const settlement: Settlement = {
      deadline: Date.now() + SETTLE_MAX_MS,
      done,
      resolve,
      quietTimer: setTimeout(() => this.deliver(settlement), SETTLE_QUIET_MS),
      isForced: false,
    };
    this.settlement = settlement;
    return settlement;
  }

  private restartQuietTimer(settlement: Settlement): void {
    clearTimeout(settlement.quietTimer);
    const untilDeadline = Math.max(settlement.deadline - Date.now(), 0);
    settlement.quietTimer = setTimeout(
      () => this.deliver(settlement),
      Math.min(SETTLE_QUIET_MS, untilDeadline)
    );
  }

  private cancelSettlement(settlement: Settlement): void {
    clearTimeout(settlement.quietTimer);
    settlement.resolve(null);
    this.settlement = null;
  }

  private async deliver(settlement: Settlement): Promise<void> {
    this.settlement = null;
    const held = [...this.heldChanges];
    this.heldChanges.clear();
    event('transaction_flush', { graphs: held.length });
    if (held.length > 0) {
      this.options.onResume?.();
    }

    const errors: BundlingError[] = [];
    this.errorCollectors.add(errors);
    this.deliveries++;
    await Promise.allSettled(held.map(async ([listener, changeEvent]) => listener(changeEvent)));
    this.deliveries--;
    this.errorCollectors.delete(errors);

    settlement.resolve({ graphs: held.length, errors });
  }
}
