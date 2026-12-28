import { stripVTControlCharacters } from 'node:util';

import { isInteractive } from './interactive';

export type ProgramStatus =
  | {
      state: 'blocked';
      kind: 'permission' | 'question' | 'auth';
      msg?: string;
    }
  | {
      state: 'working';
      title?: string;
      msg?: string;
      progress?: number;
    }
  | {
      state: 'idle';
      msg?: string;
    };

export type ProgramResult = {
  state: 'done' | 'error';
  msg?: string;
};

let hasReportedWorking = false;
let lastStatusId = 0;

function writeProgramStatus(
  status: ProgramStatus | ProgramResult | 'clear',
  id?: number,
  lastBody?: string
): string | undefined {
  try {
    if (isInteractive()) {
      const body = status === 'clear' ? 'state=clear' : formatProgramStatus(status);
      if (body !== lastBody) {
        process.stdout.write(`\x1b]7501;${body}${id ? `:id=${id}` : ''}\x1b\\`);
      }
      return body;
    }
  } catch {}
  return undefined;
}

function formatProgramStatus(status: ProgramStatus | ProgramResult): string {
  const kind = status.state === 'blocked' ? `:kind=${status.kind}` : '';
  const title =
    status.state === 'working' && status.title ? encodeProgramStatusText(status.title, 192) : '';
  const msg = status.msg ? encodeProgramStatusText(status.msg, 2048) : '';
  const progress =
    status.state === 'working' && status.progress != null
      ? `:progress=${Math.min(100, Math.max(0, Math.floor(status.progress)))}`
      : '';
  return `state=${status.state}:app=expo${kind}${progress}${title ? `:title=${title}` : ''}${msg ? `:msg=${msg}` : ''}`;
}

function encodeProgramStatusText(text: string, maxBytes: number): string {
  const line = stripVTControlCharacters(text.slice(0, 8192))
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();
  const bytes = new Uint8Array(maxBytes);
  const { written } = new TextEncoder().encodeInto(line, bytes);
  return Buffer.from(bytes.subarray(0, written)).toString('base64');
}

const activeStatusIds = new Set<number>();
let isReportingIdle = false;
let isClearingOnExit = false;

function clearOnExit() {
  if (!isClearingOnExit) {
    isClearingOnExit = true;
    process.on('exit', () => {
      for (const id of activeStatusIds) {
        writeProgramStatus('clear', id);
      }
      if (isReportingIdle) {
        writeProgramStatus('clear');
      }
    });
  }
}

export function startProgramStatus(status: ProgramStatus) {
  const id = ++lastStatusId;
  let lastStatus: string | undefined;
  const update = (status: ProgramStatus) => {
    if (status.state === 'working') {
      hasReportedWorking = true;
    }
    lastStatus = writeProgramStatus(status, id, lastStatus);
  };
  activeStatusIds.add(id);
  clearOnExit();
  update(status);
  return {
    update,
    clear() {
      activeStatusIds.delete(id);
      writeProgramStatus('clear', id);
    },
  };
}

export async function withProgramStatus<T>(
  status: ProgramStatus,
  action: () => Promise<T>
): Promise<T> {
  const programStatus = startProgramStatus(status);
  try {
    return await action();
  } finally {
    programStatus.clear();
  }
}

export function reportProgramStartup() {
  writeProgramStatus({ state: 'idle' });
}

export function reportProgramIdle(msg?: string) {
  isReportingIdle = true;
  clearOnExit();
  writeProgramStatus({ state: 'idle', msg });
}

export function reportProgramResult(result: ProgramResult) {
  if (hasReportedWorking) {
    writeProgramStatus(result);
  }
}
