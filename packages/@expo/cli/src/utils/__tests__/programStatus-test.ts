import { isInteractive } from '../interactive';
import { startProgramStatus, withProgramStatus } from '../programStatus';

jest.mock('../interactive', () => ({
  isInteractive: jest.fn(),
}));

it('clears the idle record on exit before any work has started', () => {
  jest.isolateModules(() => {
    const { isInteractive } = require('../interactive') as typeof import('../interactive');
    const { reportProgramIdle, reportProgramStartup } =
      require('../programStatus') as typeof import('../programStatus');
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const before = new Set(process.listeners('exit'));

    reportProgramStartup();
    expect(process.listenerCount('exit')).toBe(before.size);
    reportProgramIdle();
    for (const listener of process.listeners('exit')) {
      if (!before.has(listener)) {
        process.off('exit', listener);
        listener(0);
      }
    }
    const calls = write.mock.calls;
    write.mockRestore();
    expect(calls).toEqual([
      ['\x1b]7501;state=idle:app=expo\x1b\\'],
      ['\x1b]7501;state=idle:app=expo\x1b\\'],
      ['\x1b]7501;state=clear\x1b\\'],
    ]);
  });
});

describe(withProgramStatus, () => {
  it('clears only its own status when another is still active', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    await withProgramStatus({ state: 'blocked', kind: 'question' }, async () => {
      await withProgramStatus({ state: 'working' }, async () => {});
    });
    const [outer, inner] = write.mock.calls.map(([data]) => /:id=(\d+)/.exec(String(data))?.[1]);
    expect(inner).not.toBe(outer);
    expect(write.mock.calls.map(([data]) => data)).toEqual([
      `\x1b]7501;state=blocked:app=expo:kind=question:id=${outer}\x1b\\`,
      `\x1b]7501;state=working:app=expo:id=${inner}\x1b\\`,
      `\x1b]7501;state=clear:id=${inner}\x1b\\`,
      `\x1b]7501;state=clear:id=${outer}\x1b\\`,
    ]);

    write.mockRestore();
  });

  it('still runs the action when reporting the status throws', async () => {
    jest.mocked(isInteractive).mockImplementation(() => {
      throw new Error('Invalid value');
    });

    await expect(
      withProgramStatus({ state: 'blocked', kind: 'auth' }, async () => 'result')
    ).resolves.toBe('result');
  });

  it('cuts the message to 2048 bytes without splitting a character', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    await withProgramStatus({ state: 'working', msg: '€'.repeat(700) }, async () => {});
    const msg = /:msg=([^:\x1b]+)/.exec(String(write.mock.calls[0]![0]))![1]!;
    expect(Buffer.from(msg, 'base64').toString()).toBe('€'.repeat(682));

    write.mockRestore();
  });

  it('removes escape sequences from the message', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    await withProgramStatus(
      { state: 'working', msg: 'See \x1b]8;;https://expo.dev\x1b\\docs\x1b]8;;\x1b\\ now' },
      async () => {}
    );
    const msg = /:msg=([^:\x1b]+)/.exec(String(write.mock.calls[0]![0]))![1]!;
    expect(Buffer.from(msg, 'base64').toString()).toBe('See docs now');

    write.mockRestore();
  });

  it('stays fast on a message full of unterminated escape sequences', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    const start = performance.now();
    await withProgramStatus({ state: 'working', msg: '\x1b]'.repeat(100_000) }, async () => {});
    expect(performance.now() - start).toBeLessThan(1000);

    write.mockRestore();
  });

  it('cuts the title to 192 bytes without splitting a character', async () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    await withProgramStatus({ state: 'working', title: 'é'.repeat(200) }, async () => {});
    const title = /:title=([^:\x1b]+)/.exec(String(write.mock.calls[0]![0]))?.[1];
    expect(title && Buffer.from(title, 'base64').toString()).toBe('é'.repeat(96));

    write.mockRestore();
  });
});

describe(startProgramStatus, () => {
  it('updates the progress of its status until it is cleared', () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    const status = startProgramStatus({ state: 'working', progress: 0 });
    status.update({ state: 'working', progress: 42.7 });
    status.update({ state: 'working', progress: 42.2 });
    status.clear();
    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]![0]))?.[1];
    expect(write.mock.calls.map(([data]) => data)).toEqual([
      `\x1b]7501;state=working:app=expo:progress=0:id=${id}\x1b\\`,
      `\x1b]7501;state=working:app=expo:progress=42:id=${id}\x1b\\`,
      `\x1b]7501;state=clear:id=${id}\x1b\\`,
    ]);

    write.mockRestore();
  });

  it('does not throw when reporting the status throws', () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    expect(() => startProgramStatus({ state: 'working', msg: 1 as any }).clear()).not.toThrow();

    write.mockRestore();
  });

  it('adds one exit listener for any number of statuses', () => {
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);

    const first = startProgramStatus({ state: 'working' });
    const listeners = process.listenerCount('exit');
    const statuses = Array.from({ length: 20 }, () => startProgramStatus({ state: 'working' }));
    expect(process.listenerCount('exit')).toBe(listeners);

    first.clear();
    statuses.forEach((status) => status.clear());
    write.mockRestore();
  });
});
