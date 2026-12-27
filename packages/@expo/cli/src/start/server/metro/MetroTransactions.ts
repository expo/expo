import type DeltaBundler from '@expo/metro/metro/DeltaBundler';
import type MetroHmrServer from '@expo/metro/metro/HmrServer';
import type { Client as MetroHmrClient } from '@expo/metro/metro/HmrServer';
import type IncrementalBundler from '@expo/metro/metro/IncrementalBundler';
import crypto from 'node:crypto';

import { Log } from '../../../log';
import { event } from './hmrEvents';

// Metro types this listener without parameters, but DeltaCalculator calls it with a change event.
type GraphChangeListener = (changeEvent?: unknown) => Promise<void>;
type HmrClientGroup = Parameters<MetroHmrServer<MetroHmrClient>['_prepareMessage']>[0];

const DEFAULT_TTL_MS = 60_000;
const MAX_TTL_MS = 600_000;
const SETTLE_QUIET_MS = 250;
const SETTLE_MAX_MS = 5_000;
const DELIVERY_MAX_MS = 30_000;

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
  // The bundling errors that stand in the apps connected to Fast Refresh.
  errors: BundlingError[];
}

interface Lease {
  readonly label: string | undefined;
  readonly agent: string | undefined;
  readonly expiry: ReturnType<typeof setTimeout>;
}

interface GraphListener {
  readonly graph: object;
  readonly notify: GraphChangeListener;
}

interface Settlement {
  readonly deadline: number;
  readonly done: Promise<number | null>;
  readonly resolve: (flushedGraphs: number | null) => void;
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
 * A graph also stays at its last delivered revision while its change is held, so a bundle, source
 * map or symbolication request cannot take the change that its Fast Refresh clients still wait for.
 */
export class MetroTransactions {
  private readonly leases = new Map<string, Lease>();
  private readonly graphListeners = new Set<GraphListener>();
  private readonly heldChanges = new Map<object, unknown>();
  private readonly bundlingErrors = new Map<HmrClientGroup, BundlingError>();
  private settlement: Settlement | null = null;
  private deliveries = 0;
  private isPaused = false;

  constructor(private readonly options: MetroTransactionsOptions = {}) {}

  gateGraphListeners(deltaBundler: DeltaBundler): void {
    const listen = deltaBundler.listen.bind(deltaBundler);
    deltaBundler.listen = (graph, callback) => {
      const graphListener = { graph, notify: callback as GraphChangeListener };
      const gatedListener: GraphChangeListener = async (changeEvent) => {
        if (this.isHolding) {
          this.hold(graph, changeEvent);
        } else {
          await graphListener.notify(changeEvent);
        }
      };
      const unlisten = listen(graph, gatedListener);
      this.graphListeners.add(graphListener);
      return () => {
        this.graphListeners.delete(graphListener);
        if (this.getListeners(graph).length === 0) {
          this.heldChanges.delete(graph);
        }
        unlisten();
      };
    };
  }

  gateGraphUpdates(bundler: IncrementalBundler): void {
    const updateGraph = bundler.updateGraph.bind(bundler);
    bundler.updateGraph = async (revision, reset) => {
      if (this.heldChanges.has(revision.graph) && this.deliveries === 0 && !reset) {
        return {
          revision,
          delta: { added: new Map(), modified: new Map(), deleted: new Set(), reset: false },
        };
      }
      return updateGraph(revision, reset);
    };
  }

  trackBundlingErrors(hmrServer: MetroHmrServer<MetroHmrClient>): void {
    const prepareMessage = hmrServer._prepareMessage.bind(hmrServer);
    hmrServer._prepareMessage = async (group, ...args) => {
      const message = await prepareMessage(group, ...args);
      if (message.type === 'error') {
        const { type, message: errorMessage } = message.body;
        this.bundlingErrors.set(group, { type, message: errorMessage });
      } else {
        this.bundlingErrors.delete(group);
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
    this.pause();
    event('transaction_begin', { id, label: label ?? null, agent: agent ?? null, ttl: leaseMs });
    return { id, expiresAt: Date.now() + leaseMs };
  }

  async end(id: string): Promise<TransactionFlushResult> {
    this.release(id);
    if (this.leases.size > 0) {
      return this.toResult(null);
    }
    return this.toResult(this.settlement ? await this.settlement.done : 0);
  }

  async flush(): Promise<TransactionFlushResult> {
    if (!this.isHolding) {
      return this.toResult(0);
    }
    const settlement = this.settlement ?? this.settle();
    settlement.isForced = true;
    return this.toResult(await settlement.done);
  }

  private get isHolding(): boolean {
    return this.leases.size > 0 || this.settlement != null;
  }

  private getListeners(graph: object): GraphChangeListener[] {
    return [...this.graphListeners].flatMap((listener) =>
      listener.graph === graph ? listener.notify : []
    );
  }

  private toResult(flushedGraphs: number | null): TransactionFlushResult {
    return {
      open: this.leases.size,
      flushedGraphs,
      errors: flushedGraphs == null ? [] : this.getBundlingErrors(),
    };
  }

  private getBundlingErrors(): BundlingError[] {
    const errors: BundlingError[] = [];
    for (const [group, error] of this.bundlingErrors) {
      if (group.clients.size === 0) {
        this.bundlingErrors.delete(group);
      } else if (!errors.some((e) => e.type === error.type && e.message === error.message)) {
        errors.push(error);
      }
    }
    return errors;
  }

  private hold(graph: object, changeEvent: unknown): void {
    this.heldChanges.set(graph, changeEvent);
    this.pause();
    if (this.settlement) {
      this.restartQuietTimer(this.settlement);
    }
  }

  private pause(): void {
    if (this.isPaused || this.leases.size === 0 || this.heldChanges.size === 0) {
      return;
    }
    this.isPaused = true;
    const leases = [...this.leases.values()];
    const agents = new Set(leases.flatMap(({ agent }) => agent ?? []));
    this.options.onPause?.({
      labels: leases.flatMap(({ label }) => label ?? []),
      agent: agents.size === 1 ? [...agents][0] : undefined,
    });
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
    const done = new Promise<number | null>((_resolve) => {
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
    if (this.isPaused) {
      this.isPaused = false;
      this.options.onResume?.();
    }

    this.deliveries++;
    const notified = Promise.allSettled(
      held.flatMap(([graph, changeEvent]) =>
        this.getListeners(graph).map(async (notify) => notify(changeEvent))
      )
    );
    // A listener that never settles must not keep `end`, `flush` or a reload waiting.
    const deadline = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, DELIVERY_MAX_MS);
      notified.finally(() => clearTimeout(timer));
    });
    await Promise.race([notified, deadline]);
    this.deliveries--;

    settlement.resolve(held.length);
  }
}
