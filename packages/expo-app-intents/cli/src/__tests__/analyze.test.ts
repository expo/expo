import fs from 'fs';
import os from 'os';
import path from 'path';

import { runAnalyze } from '../analyze';

describe(runAnalyze, () => {
  let projectRoot: string;
  let derivedDataRoot: string;
  let run: jest.Mock;

  function createApp(appPath: string, modifiedAt = '2026-01-01'): string {
    fs.mkdirSync(appPath, { recursive: true });
    fs.utimesSync(appPath, new Date(modifiedAt), new Date(modifiedAt));
    return appPath;
  }

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-app-intents-analyze-'));
    derivedDataRoot = path.join(projectRoot, 'DerivedData');
    fs.mkdirSync(path.join(projectRoot, 'ios/MyApp.xcodeproj'), { recursive: true });
    run = jest.fn(async () => 0);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it("passes the options to the analyzer and returns the analyzer's exit code", async () => {
    const app = createApp(path.join(projectRoot, 'custom/MyApp.app'));
    run.mockImplementation(async ([command]) => (command === '--find' ? 0 : 3));

    await expect(
      runAnalyze({ projectRoot, app: 'custom/MyApp.app', language: 'de', format: 'json', run })
    ).resolves.toBe(3);

    expect(run).toHaveBeenLastCalledWith(
      ['sirimetadataanalyzer', app, '--language', 'de', '--format', 'json'],
      'inherit'
    );
    // Anything else on stdout would break `--format json`.
    expect(console.log).not.toHaveBeenCalled();
  });

  it('picks the newest iOS build of the project across ios/build and DerivedData', async () => {
    const inDerivedData = (products: string, modifiedAt: string) =>
      createApp(path.join(derivedDataRoot, products, 'MyApp.app'), modifiedAt);
    createApp(
      path.join(projectRoot, 'ios/build/Build/Products/Debug-iphonesimulator/MyApp.app'),
      '2026-03-01'
    );
    const newest = inDerivedData('MyApp-abc/Build/Products/Release-iphoneos', '2026-05-01');
    inDerivedData('MyApp-def/Build/Products/Debug-iphonesimulator', '2026-04-01');
    inDerivedData('OtherMyApp-abc/Build/Products/Debug-iphonesimulator', '2026-06-01');
    inDerivedData('MyApp-abc/Build/Products/Debug-maccatalyst', '2026-06-01');

    await runAnalyze({ projectRoot, derivedDataRoot, run });

    expect(run).toHaveBeenLastCalledWith(['sirimetadataanalyzer', newest], 'inherit');
  });

  it.each([
    ['the --app path does not exist', { app: 'missing/MyApp.app' }],
    ['no build exists', {}],
  ])('tells the developer to build the app or pass --app when %s', async (_, options) => {
    await expect(runAnalyze({ projectRoot, derivedDataRoot, run, ...options })).rejects.toThrow(
      /npx expo run:ios.*--app/
    );
  });

  it('names Xcode 27.3 when the analyzer is missing', async () => {
    createApp(path.join(projectRoot, 'MyApp.app'));
    run.mockResolvedValue(1);

    await expect(runAnalyze({ projectRoot, app: 'MyApp.app', run })).rejects.toThrow(/Xcode 27\.3/);
  });
});
