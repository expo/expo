import { isInteractive } from '../interactive';
import { withProgramStatus } from '../programStatus';

jest.mock('../interactive', () => ({
  isInteractive: jest.fn(),
}));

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
