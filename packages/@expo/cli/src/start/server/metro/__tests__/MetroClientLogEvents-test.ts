import { flushEventLogger, installEventLogger } from '2g';
import { Terminal } from '@expo/metro/metro-core';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { MetroTerminalReporter } from '../MetroTerminalReporter';
import type { ClientLogEvent } from '../TerminalReporter.types';

jest.unmock('fs');
jest.unmock('node:fs');

it('writes the app and platform of each Metro error to the event log', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'expo-client-log-'));
  const logFile = join(directory, 'events.jsonl');
  try {
    installEventLogger(logFile);
    const reporter = new MetroTerminalReporter('/', new Terminal(new PassThrough()));

    const sources: Pick<ClientLogEvent, 'app' | 'platform'>[] = [
      { app: 'dev.example.ios', platform: 'ios' },
      { app: 'dev.example.android', platform: 'android' },
      {},
    ];
    for (const source of sources) {
      reporter.update({ type: 'client_log', level: 'error', data: ['Oops'], ...source });
    }

    await flushEventLogger();
    const events = readFileSync(logFile, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((event) => event._e === 'metro:client_log');

    expect(events).toMatchObject([
      { app: 'dev.example.ios', platform: 'ios', level: 'error', data: ['Oops'] },
      { app: 'dev.example.android', platform: 'android', level: 'error', data: ['Oops'] },
      { app: null, platform: null, level: 'error', data: ['Oops'] },
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
