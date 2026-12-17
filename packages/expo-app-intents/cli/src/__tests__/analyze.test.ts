import fs from 'fs';
import os from 'os';
import path from 'path';

import { runAnalyze } from '../analyze';
import type { RunCommand } from '../analyze';

type Call = { command: string; args: string[] };

function createRunner({
  analyzerInstalled = true,
  analyzerExitCode = 0,
}: { analyzerInstalled?: boolean; analyzerExitCode?: number } = {}) {
  const calls: Call[] = [];
  const run: RunCommand = async (command, args) => {
    calls.push({ command, args });
    if (args[0] === '--find') {
      return analyzerInstalled ? 0 : 1;
    }
    return analyzerExitCode;
  };
  return { run, calls };
}

function analyzerCall(calls: Call[]): Call | undefined {
  return calls.find((call) => call.args[0] === 'sirimetadataanalyzer');
}

describe(runAnalyze, () => {
  let tempDir: string;
  let projectRoot: string;
  let derivedDataRoot: string;

  async function createApp(appPath: string, modifiedAt: Date): Promise<string> {
    await fs.promises.mkdir(appPath, { recursive: true });
    await fs.promises.utimes(appPath, modifiedAt, modifiedAt);
    return appPath;
  }

  beforeEach(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'expo-app-intents-analyze-'));
    projectRoot = path.join(tempDir, 'project');
    derivedDataRoot = path.join(tempDir, 'DerivedData');
    await fs.promises.mkdir(path.join(projectRoot, 'ios', 'SiriMemories.xcodeproj'), {
      recursive: true,
    });
    await fs.promises.mkdir(derivedDataRoot, { recursive: true });
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  it('analyzes the app passed with --app, relative to the project root', async () => {
    const appPath = await createApp(
      path.join(projectRoot, 'custom', 'SiriMemories.app'),
      new Date('2026-01-01')
    );
    const { run, calls } = createRunner();

    await expect(
      runAnalyze({ projectRoot, app: 'custom/SiriMemories.app', derivedDataRoot, run })
    ).resolves.toBe(0);

    expect(analyzerCall(calls)).toEqual({
      command: 'xcrun',
      args: ['sirimetadataanalyzer', appPath],
    });
  });

  it('fails when the --app path does not exist', async () => {
    const { run, calls } = createRunner();

    await expect(
      runAnalyze({ projectRoot, app: 'missing/SiriMemories.app', derivedDataRoot, run })
    ).rejects.toThrow(path.join(projectRoot, 'missing', 'SiriMemories.app'));
    expect(analyzerCall(calls)).toBeUndefined();
  });

  it('picks the newest build across ios/build and DerivedData', async () => {
    await createApp(
      path.join(projectRoot, 'ios/build/Build/Products/Debug-iphonesimulator/SiriMemories.app'),
      new Date('2026-03-01')
    );
    const newest = await createApp(
      path.join(
        derivedDataRoot,
        'SiriMemories-abc123/Build/Products/Release-iphoneos/SiriMemories.app'
      ),
      new Date('2026-05-01')
    );
    await createApp(
      path.join(
        derivedDataRoot,
        'SiriMemories-def456/Build/Products/Debug-iphonesimulator/SiriMemories.app'
      ),
      new Date('2026-04-01')
    );
    await createApp(
      path.join(
        derivedDataRoot,
        'OtherSiriMemories-abc123/Build/Products/Debug-iphonesimulator/SiriMemories.app'
      ),
      new Date('2026-06-01')
    );
    await createApp(
      path.join(
        derivedDataRoot,
        'SiriMemories-abc123/Build/Products/Debug-maccatalyst/SiriMemories.app'
      ),
      new Date('2026-06-01')
    );
    const { run, calls } = createRunner();

    await runAnalyze({ projectRoot, derivedDataRoot, run });

    expect(analyzerCall(calls)?.args).toEqual(['sirimetadataanalyzer', newest]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(newest));
    expect(console.log).not.toHaveBeenCalled();
  });

  it('tells the developer to build the app or pass --app when no build exists', async () => {
    const { run, calls } = createRunner();

    const analysis = runAnalyze({ projectRoot, derivedDataRoot, run });

    await expect(analysis).rejects.toThrow(/SiriMemories/);
    await expect(analysis).rejects.toThrow(/npx expo run:ios/);
    await expect(analysis).rejects.toThrow(/--app/);
    expect(analyzerCall(calls)).toBeUndefined();
  });

  it('tells the developer to pass --app when the project has no Xcode project', async () => {
    await fs.promises.rm(path.join(projectRoot, 'ios'), { recursive: true });
    const { run } = createRunner();

    await expect(runAnalyze({ projectRoot, derivedDataRoot, run })).rejects.toThrow(/--app/);
  });

  it('names Xcode 27.3 and DEVELOPER_DIR when the analyzer is missing', async () => {
    await createApp(path.join(projectRoot, 'SiriMemories.app'), new Date('2026-01-01'));
    const { run, calls } = createRunner({ analyzerInstalled: false });

    const analysis = runAnalyze({ projectRoot, app: 'SiriMemories.app', derivedDataRoot, run });

    await expect(analysis).rejects.toThrow(/Xcode 27\.3/);
    await expect(analysis).rejects.toThrow(/DEVELOPER_DIR/);
    expect(calls).toEqual([{ command: 'xcrun', args: ['--find', 'sirimetadataanalyzer'] }]);
  });

  it('passes --language and --format to the analyzer', async () => {
    const appPath = await createApp(
      path.join(projectRoot, 'SiriMemories.app'),
      new Date('2026-01-01')
    );
    const { run, calls } = createRunner();

    await runAnalyze({
      projectRoot,
      app: 'SiriMemories.app',
      language: 'de',
      format: 'json',
      derivedDataRoot,
      run,
    });

    expect(analyzerCall(calls)?.args).toEqual([
      'sirimetadataanalyzer',
      appPath,
      '--language',
      'de',
      '--format',
      'json',
    ]);
  });

  it("returns the analyzer's exit code", async () => {
    await createApp(path.join(projectRoot, 'SiriMemories.app'), new Date('2026-01-01'));
    const { run } = createRunner({ analyzerExitCode: 1 });

    await expect(
      runAnalyze({ projectRoot, app: 'SiriMemories.app', derivedDataRoot, run })
    ).resolves.toBe(1);
  });
});
