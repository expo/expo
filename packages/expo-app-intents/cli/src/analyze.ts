import { spawn } from 'child_process';
import { IOSConfig } from 'expo/config-plugins';
import fs from 'fs';
import os from 'os';
import path from 'path';

export type AnalyzeOptions = {
  projectRoot: string;
  /** A built `.app`, a `Metadata.appintents` folder, or an `extract.actionsdata` file. */
  app?: string;
  language?: string;
  format?: string;
  derivedDataRoot?: string;
  /** Runs `xcrun` and resolves with its exit code. */
  run?: (args: string[], stdio: 'inherit' | 'ignore') => Promise<number>;
};

const ANALYZER = 'sirimetadataanalyzer';

function runXcrun(args: string[], stdio: 'inherit' | 'ignore'): Promise<number> {
  return new Promise((resolve) => {
    spawn('xcrun', args, { stdio })
      .on('error', () => resolve(1))
      .on('close', (code) => resolve(code ?? 1));
  });
}

/** Runs Apple's App Intents metadata analyzer on the app and resolves with its exit code. */
export async function runAnalyze({
  projectRoot,
  app,
  language,
  format,
  derivedDataRoot = path.join(os.homedir(), 'Library/Developer/Xcode/DerivedData'),
  run = runXcrun,
}: AnalyzeOptions): Promise<number> {
  const appPath = app
    ? path.resolve(projectRoot, app)
    : findNewestBuiltApp(projectRoot, derivedDataRoot);
  if (!appPath || !fs.existsSync(appPath)) {
    throw new Error(
      `Could not find ${appPath ?? 'a built iOS app of this project in ios/build or DerivedData'}. ` +
        `Build the app with \`npx expo run:ios\`, or pass the path to a built .app with --app.`
    );
  }

  if ((await run(['--find', ANALYZER], 'ignore')) !== 0) {
    throw new Error(
      `Could not find ${ANALYZER} in the selected Xcode. The analyzer ships with Xcode 27.3 or ` +
        `later. Select that Xcode with \`sudo xcode-select -s <path to Xcode.app>\`, or set ` +
        `DEVELOPER_DIR to its Contents/Developer folder.`
    );
  }

  // stderr keeps stdout parseable with --format json.
  console.error(`Analyzing ${appPath}\n`);
  return run(
    [
      ANALYZER,
      appPath,
      ...(language ? ['--language', language] : []),
      ...(format ? ['--format', format] : []),
    ],
    'inherit'
  );
}

function findNewestBuiltApp(projectRoot: string, derivedDataRoot: string): string | undefined {
  const [project] = IOSConfig.Paths.getAllXcodeProjectPaths(projectRoot);
  if (!project) {
    return undefined;
  }
  const name = path.basename(project, '.xcodeproj');
  const buildRoots = [
    path.join(projectRoot, 'ios/build'),
    ...readDirectory(derivedDataRoot).filter((root) => path.basename(root).startsWith(`${name}-`)),
  ];
  const modifiedAt = (app: string) => fs.statSync(app).mtimeMs;
  return buildRoots
    .flatMap((root) => readDirectory(path.join(root, 'Build/Products')))
    .filter((products) => path.basename(products).includes('-iphone'))
    .map((products) => path.join(products, `${name}.app`))
    .filter((app) => fs.existsSync(app))
    .sort((a, b) => modifiedAt(b) - modifiedAt(a))[0];
}

function readDirectory(directory: string): string[] {
  return fs.existsSync(directory)
    ? fs.readdirSync(directory).map((entry) => path.join(directory, entry))
    : [];
}
