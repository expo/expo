import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

import e2eNames from '../utils/e2eNames.json';

const exec = promisify(execFile);
const cli = process.env.OBSERVE_E2E_CLI ?? 'eas';
const { environment } = e2eNames;

class EasCommandError extends Error {
  get isUsageError() {
    // The last pattern is a GraphQL error for an input field that the API does not have.
    return /invalid argument|unexpected argument|nonexistent flag|is not defined by type/i.test(
      this.message
    );
  }
}

export type Property = { key: string; type: string; value: string };
export type Event = {
  name: string;
  id: string;
  sessionId: string | null;
  properties: Property[];
  severityText?: string | null;
  appUpdateId?: string | null;
  environment?: string | null;
};
export type Entry = Event & {
  source: 'metric' | 'log' | 'span';
  routeName?: string | null;
  customParams?: Record<string, unknown> | null;
  value?: number;
};
export type Span = {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  name: string;
  durationMs: number;
  statusCode: string;
  statusMessage: string | null;
  events: { name: string }[];
  attributes: Property[];
  http: { statusCode: number; method: string; urlHost: string; urlFull: string } | null;
};
export type ErrorOccurrence = { id: string; sessionId: string | null; properties: Property[] };
type Page = { pageInfo?: { hasNextPage: boolean; endCursor: string | null } };
type Session = {
  entries: Entry[];
  metadata: { appVersion: string; appBuildNumber: string; deviceOs: string } | null;
  // A test that expects no entry of a kind must first see that the list of that kind is complete.
  hasMoreMetricEvents: boolean;
  hasMoreLogEvents: boolean;
};

export function property(properties: Property[] | undefined, key: string) {
  return properties?.find((item) => item.key === key);
}

export async function eas<T>(...args: string[]): Promise<T> {
  const projectId = process.env.OBSERVE_E2E_PROJECT_ID;
  if (!projectId) throw new Error('Set OBSERVE_E2E_PROJECT_ID before running the suite.');
  const command = [`observe:${args[0]}`, ...args.slice(1)];
  try {
    const { stdout } = await exec(
      cli,
      [...command, '--project-id', projectId, '--json', '--non-interactive'],
      { timeout: 15_000, maxBuffer: 8 * 1024 * 1024 }
    );
    return JSON.parse(stdout) as T;
  } catch (error) {
    throw new EasCommandError(`${cli} ${command.join(' ')} failed: ${String(error)}`, {
      cause: error,
    });
  }
}

async function pages<T>(key: string, ...args: string[]): Promise<T[]> {
  const items: T[] = [];
  let after: string[] = [];
  for (let page = 0; page < 10; page++) {
    const result = await eas<Page & Record<string, T[]>>(...args, '--limit', '100', ...after);
    if (!Array.isArray(result[key])) throw new Error(`EAS CLI response did not contain ${key}`);
    items.push(...result[key]);
    if (!result.pageInfo?.hasNextPage) return items;
    const cursor = result.pageInfo.endCursor;
    if (!cursor || cursor === after[1])
      throw new Error('EAS CLI pagination cursor did not advance');
    after = ['--after', cursor];
  }
  throw new Error(`EAS CLI result exceeded ten pages for ${args.slice(0, 2).join(' ')}`);
}

function startTime() {
  return process.env.OBSERVE_E2E_STARTED_AT ?? new Date(Date.now() - 3_600_000).toISOString();
}

export function events(name: string, sessionId?: string) {
  return pages<Event>(
    'events',
    'events',
    name,
    '--environment',
    environment,
    '--start',
    startTime(),
    ...(sessionId ? ['--session-id', sessionId] : [])
  );
}

// Lists the occurrences of one error group that have the attribute `key=value`.
export function errorOccurrences(fingerprint: string, attribute: string) {
  return pages<ErrorOccurrence>(
    'occurrences',
    'errors',
    '--fingerprint',
    fingerprint,
    '--attribute',
    attribute,
    '--environment',
    environment,
    '--start',
    startTime()
  );
}

export function spans(sessionId: string) {
  return pages<Span>('spans', 'traces', '--session-id', sessionId, '--environment', environment);
}

export function session(sessionId: string) {
  return eas<Session>('session', sessionId);
}

export async function poll<T>(
  description: string,
  read: () => Promise<T>,
  ready: (result: T) => boolean
): Promise<T> {
  const deadline = Date.now() + 75_000;
  let lastError: EasCommandError | undefined;
  do {
    try {
      const result = await read();
      if (ready(result)) return result;
      lastError = undefined;
    } catch (error) {
      if (!(error instanceof EasCommandError) || error.isUsageError) throw error;
      lastError = error;
    }
    if (Date.now() + 2500 >= deadline) break;
    await delay(2500);
  } while (Date.now() < deadline);
  throw new Error(`EAS Observe did not return ${description} before the polling deadline`, {
    cause: lastError,
  });
}

export function markers(runId: string) {
  return pages<Event>(
    'events',
    'events',
    e2eNames.marker,
    '--environment',
    environment,
    '--property',
    `run_id=${runId}`
  );
}

export async function marker(runId: string, phase = 'main') {
  const matches = (item: Event) =>
    item.sessionId &&
    property(item.properties, 'run_id')?.value === runId &&
    property(item.properties, 'phase')?.value === phase;
  const found = await poll(
    `marker ${runId} (${phase})`,
    () => markers(runId),
    (result) => result.some(matches)
  );
  const event = found.find(matches);
  if (!event?.sessionId) throw new Error(`Marker ${runId} has no session ID`);
  return { ...event, sessionId: event.sessionId };
}

export function names(entries: Entry[]) {
  return entries.map((entry) => entry.name);
}

export function hasMessage(entry: Entry, text: string) {
  return !!property(entry.properties, 'message')?.value.includes(text);
}

// Finds one error for each message. The name of an error entry is the error type.
export async function errorEntries(sessionId: string, messages: string[]) {
  const { entries } = await poll(
    `errors ${messages.join(', ')} in ${sessionId}`,
    () => session(sessionId),
    ({ entries }) => messages.every((text) => entries.some((entry) => hasMessage(entry, text)))
  );
  return messages.map((text) => entries.find((entry) => hasMessage(entry, text))!);
}
