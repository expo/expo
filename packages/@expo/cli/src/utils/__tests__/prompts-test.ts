import prompts from 'prompts';
import { PassThrough } from 'stream';

import { confirmAsync, createSelectionFilter, promptAsync } from '../prompts';

jest.mock('prompts', () => jest.fn(async () => ({ value: true })));
jest.mock('../interactive', () => ({
  isInteractive: () => true,
}));

const exitListeners = process.listeners('exit');

describe(promptAsync, () => {
  let write: jest.SpyInstance;

  beforeEach(() => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    write.mockRestore();
  });

  it(`reports blocked while prompting and clears it afterwards`, async () => {
    await confirmAsync({ message: '\u001b[1mInstall\u001b[22m\nexpo-dev-client?' });

    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]?.[0]))?.[1];
    expect(write.mock.calls).toEqual([
      [
        `\x1b]7501;state=blocked:app=expo:kind=permission:msg=SW5zdGFsbCBleHBvLWRldi1jbGllbnQ/:id=${id}\x1b\\`,
      ],
      [`\x1b]7501;state=clear:id=${id}\x1b\\`],
    ]);
  });

  it(`reports the kind passed by the caller`, async () => {
    await promptAsync(
      { type: 'text', name: 'otp', message: 'One-time password' },
      { programStatusKind: 'auth' }
    );

    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]?.[0]))?.[1];
    expect(write.mock.calls[0]).toEqual([
      `\x1b]7501;state=blocked:app=expo:kind=auth:msg=T25lLXRpbWUgcGFzc3dvcmQ=:id=${id}\x1b\\`,
    ]);
  });

  it(`clears the status if the process exits while prompting`, async () => {
    let writesWhilePrompting: unknown[][] = [];
    jest.mocked(prompts).mockImplementationOnce(async () => {
      for (const listener of process.listeners('exit')) {
        if (!exitListeners.includes(listener)) listener(0);
      }
      writesWhilePrompting = [...write.mock.calls];
      return { value: true };
    });

    await confirmAsync({ message: 'Continue?' });

    const id = /:id=(\d+)/.exec(String(write.mock.calls[0]?.[0]))?.[1];
    expect(writesWhilePrompting).toEqual([
      [`\x1b]7501;state=blocked:app=expo:kind=permission:msg=Q29udGludWU/:id=${id}\x1b\\`],
      [`\x1b]7501;state=clear:id=${id}\x1b\\`],
    ]);
  });
});

describe(createSelectionFilter, () => {
  it(`searches values`, async () => {
    const filter = createSelectionFilter();
    const choices = [{ title: 'bacon' }, { title: `\\hey` }];

    for (const [search, result] of [
      [`\\`, `\\hey`],
      [`on`, `bacon`],
    ]) {
      expect(await filter(search, choices)).toEqual([{ title: result }]);
    }
    // escaped
    expect(await filter('\\\n\t\r', choices)).toEqual([]);
  });
});

describe('closed stdin', () => {
  let stdin: PassThrough;

  beforeEach(() => {
    stdin = new PassThrough();
    jest.spyOn(process, 'stdin', 'get').mockReturnValue(stdin as unknown as typeof process.stdin);
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it(`fails when stdin closes while prompting`, async () => {
    jest.mocked(prompts).mockImplementationOnce(() => new Promise(() => {}));

    const result = confirmAsync({ message: 'Continue?' });
    stdin.end();
    stdin.resume();

    const pending = new Promise((resolve) => setTimeout(resolve, 100, 'still pending'));
    await expect(Promise.race([result, pending])).rejects.toThrow(
      'Input is required, but stdin was closed.\nRequired input:\n> Continue?'
    );
  });

  it(`fails when stdin was already closed`, async () => {
    stdin.end();
    stdin.resume();
    await new Promise((resolve) => stdin.once('end', resolve));

    await expect(confirmAsync({ message: 'Continue?' })).rejects.toThrow(
      'Input is required, but stdin was closed.\nRequired input:\n> Continue?'
    );
  });
});
