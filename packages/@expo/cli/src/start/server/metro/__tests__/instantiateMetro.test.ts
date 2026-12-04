import { Log } from '../../../../log';
import {
  event,
  isWatchEnabled,
  LogRespectingTerminal,
  moveHmrClientGroupToRevision,
  prewarmTransformPool,
} from '../instantiateMetro';
import { createFakeTTYStream } from './fixtures/fakeTerminalStream';

jest.mock('../../../../log');
jest.mock('2g', () => {
  const actual = jest.requireActual('2g');
  return {
    ...actual,
    events: Object.assign(
      (category: string) => Object.assign(jest.fn(), actual.events(category)),
      actual.events
    ),
  };
});
jest.mock(
  '@expo/metro/metro-config/defaults/getMaxWorkers',
  () => (workers?: number) => workers ?? 2
);

describe('server console events', () => {
  let stderr: jest.SpyInstance;

  beforeEach(() => {
    stderr = jest.spyOn(process.stderr, 'write').mockReturnValue(true);
  });

  afterEach(() => {
    stderr.mockRestore();
  });

  it('records warning arguments while preserving terminal formatting', () => {
    console.warn('Deep import: %s', 'react-native/asset-registry');
    expect(event).toHaveBeenCalledWith('server_log', {
      level: 'warn',
      data: ['Deep import: %s', 'react-native/asset-registry'],
    });
    expect(stderr).toHaveBeenCalledWith('Deep import: react-native/asset-registry\n');
  });

  it('does not record blank separator calls', () => {
    console.warn();
    expect(event).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith('\n');
  });
});

describe(prewarmTransformPool, () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('warms every transform worker', async () => {
    const done = jest.fn();
    jest.spyOn(event, 'span').mockReturnValue(done as any);
    const transformFile = jest.fn().mockResolvedValue(undefined);

    await prewarmTransformPool({ transformFile } as any, 2);

    expect(transformFile).toHaveBeenCalledTimes(2);
    expect(transformFile.mock.calls.map(([filePath]) => filePath)).toEqual([
      '/__prewarm__/0.js',
      '/__prewarm__/1.js',
    ]);
    expect(transformFile.mock.calls[0][1]).toMatchObject({
      customTransformOptions: {
        prewarm: '1',
        bytecode: '1',
        engine: 'hermes',
      },
      dev: true,
      minify: false,
      platform: 'ios',
      type: 'module',
      unstable_transformProfile: 'hermes-stable',
    });
    expect(transformFile.mock.calls[0][2]).toBeInstanceOf(Buffer);
    expect(done).toHaveBeenCalledWith('prewarm', { workers: 2 });
  });

  it('skips prewarming when Metro uses one worker', async () => {
    const span = jest.spyOn(event, 'span');
    const transformFile = jest.fn();

    await prewarmTransformPool({ transformFile } as any, 1);

    expect(transformFile).not.toHaveBeenCalled();
    expect(span).not.toHaveBeenCalled();
  });

  it('settles synchronous and asynchronous transform errors', async () => {
    const done = jest.fn();
    jest.spyOn(event, 'span').mockReturnValue(done as any);
    const transformFile = jest
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('synchronous transform error');
      })
      .mockRejectedValueOnce(new Error('asynchronous transform error'));

    await expect(prewarmTransformPool({ transformFile } as any, 2)).resolves.toBeUndefined();

    expect(transformFile).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledWith('prewarm', { workers: 2 });
  });
});

describe(isWatchEnabled, () => {
  const originalValue = process.env.CI;

  beforeEach(() => {
    delete process.env.CI;
  });

  afterEach(() => {
    process.env.CI = originalValue;
  });

  it('is enabled without CI', () => {
    expect(isWatchEnabled()).toBe(true);
  });

  it('is enabled with CI=false', () => {
    process.env.CI = 'false';
    expect(isWatchEnabled()).toBe(true);
  });

  it('is disabled with CI=true', () => {
    process.env.CI = 'true';
    expect(isWatchEnabled()).toBe(false);
    expect(Log.log).toHaveBeenCalledWith(expect.stringContaining('Metro is running in CI mode'));
  });
});

describe(LogRespectingTerminal, () => {
  const originalWrite = process.stderr.write;
  const originalIsTTY = process.stdout.isTTY;
  const originalConsole = { ...console };
  let written: string[];

  beforeEach(() => {
    written = [];
    process.stderr.write = ((chunk: string) => {
      written.push(chunk);
      return true;
    }) as typeof process.stderr.write;
    process.stdout.isTTY = true;
  });

  afterEach(() => {
    process.stderr.write = originalWrite;
    process.stdout.isTTY = originalIsTTY;
    Object.assign(console, originalConsole);
  });

  async function settle(terminal: LogRespectingTerminal) {
    for (let i = 0; i < 5; i++) {
      await terminal.flush();
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  it('commits the live line before a whole line written to stderr in a TTY', async () => {
    const { stream, lines } = createFakeTTYStream();
    const terminal = new LogRespectingTerminal(stream);
    const line = terminal.logLive(' LOG  Tapped send');
    await settle(terminal);

    process.stderr.write('inspector:console_session_closed\n');
    await settle(terminal);

    expect(line.update(' LOG   2  Tapped send')).toBe(false);
    expect(written).toEqual(['inspector:console_session_closed\n']);
    expect(lines()).toEqual([' LOG  Tapped send']);
  });

  it('commits a line logged live while a stderr line waits to be written', async () => {
    const { stream, lines } = createFakeTTYStream();
    const terminal = new LogRespectingTerminal(stream);

    process.stderr.write('inspector:console_session_opened\n');
    const line = terminal.logLive(' WARN  Shadow set');
    await settle(terminal);

    expect(line.update(' WARN   2  Shadow set')).toBe(false);
    expect(written).toEqual(['inspector:console_session_opened\n']);
    expect(lines()).toEqual([' WARN  Shadow set']);
  });

  it('writes a partial line to stderr as it is', () => {
    const { stream } = createFakeTTYStream();
    const terminal = new LogRespectingTerminal(stream);
    const line = terminal.logLive(' LOG  Tapped send');

    process.stderr.write('⠋ Loading');

    expect(written).toEqual(['⠋ Loading']);
    expect(line.update(' LOG   2  Tapped send')).toBe(true);
  });
});

describe(moveHmrClientGroupToRevision, () => {
  function createClientGroup(revisionId: string) {
    const client = { optedIntoHMR: true, revisionIds: [revisionId], sendFn: jest.fn() };
    const group = {
      clients: new Set([client]),
      clientUrl: new URL('http://localhost:8081/index.bundle?platform=ios'),
      revisionId,
      unlisten: jest.fn(),
      graphOptions: { lazy: false, shallow: false },
    };
    return { client, group };
  }

  it('moves a registered group and its clients to the new revision', () => {
    const { client, group } = createClientGroup('rev0');
    const clientGroups = new Map([['rev0', group]]);

    moveHmrClientGroupToRevision(clientGroups, group, 'rev1');

    expect([...clientGroups]).toEqual([['rev1', group]]);
    expect(client.revisionIds).toEqual(['rev1']);
  });

  it('does not add back a group whose last client disconnected during the update', () => {
    const { client, group } = createClientGroup('rev0');
    const clientGroups = new Map([['rev0', group]]);
    // Metro's `onClientDisconnect` removes a group, and stops it listening, with its last client.
    group.clients.delete(client);
    clientGroups.delete('rev0');

    moveHmrClientGroupToRevision(clientGroups, group, 'rev1');

    expect(clientGroups.size).toBe(0);
  });
});
