import { spawn } from 'child_process';
import { IOSConfig } from 'expo/config-plugins';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

export type RunCommand = (
  command: string,
  args: string[],
  stdio: 'inherit' | 'ignore'
) => Promise<number>;

export type AnalyzeOptions = {
  projectRoot: string;
  /** A built `.app`, a `Metadata.appintents` folder, or an `extract.actionsdata` file. */
  app?: string;
  language?: string;
  format?: string;
  derivedDataRoot?: string;
  run?: RunCommand;
};

const ANALYZER = 'sirimetadataanalyzer';

const DEFAULT_DERIVED_DATA_ROOT = path.join(
  os.homedir(),
  'Library',
  'Developer',
  'Xcode',
  'DerivedData'
);

const runCommand: RunCommand = (command, args, stdio) =>
  new Promise((resolve, reject) => {
    spawn(command, args, { stdio })
      .on('error', reject)
      .on('close', (code) => resolve(code ?? 1));
  });

/** Runs Apple's App Intents metadata analyzer on the app and resolves with its exit code. */
export async function runAnalyze({
  projectRoot,
  app,
  language,
  format,
  derivedDataRoot = DEFAULT_DERIVED_DATA_ROOT,
  run = runCommand,
}: AnalyzeOptions): Promise<number> {
  const appPath = app
    ? await resolveExplicitAppAsync(projectRoot, app)
    : await findNewestBuiltAppAsync(projectRoot, derivedDataRoot);

  if (!(await isAnalyzerInstalledAsync(run))) {
    throw new Error(
      `Could not find ${ANALYZER} in the selected Xcode. The analyzer ships with Xcode 27.3 or ` +
        `later. Select that Xcode with \`sudo xcode-select -s <path to Xcode.app>\`, or set ` +
        `DEVELOPER_DIR to its Contents/Developer folder.`
    );
  }

  // stderr keeps stdout parseable with --format json.
  console.error(`Analyzing ${appPath}\n`);
  return run(
    'xcrun',
    [
      ANALYZER,
      appPath,
      ...(language ? ['--language', language] : []),
      ...(format ? ['--format', format] : []),
    ],
    'inherit'
  );
}

async function resolveExplicitAppAsync(projectRoot: string, app: string): Promise<string> {
  const appPath = path.resolve(projectRoot, app);
  if (!(await existsAsync(appPath))) {
    throw new Error(
      `Could not analyze ${appPath} because it does not exist. Pass --app the path to a built ` +
        `.app, a Metadata.appintents folder, or an extract.actionsdata file.`
    );
  }
  return appPath;
}

async function findNewestBuiltAppAsync(
  projectRoot: string,
  derivedDataRoot: string
): Promise<string> {
  const name = getXcodeProjectName(projectRoot);
  const localProducts = path.join(projectRoot, 'ios', 'build', 'Build', 'Products');
  const derivedDataProducts = (await readDirectoryAsync(derivedDataRoot))
    .filter((entry) => entry.startsWith(`${name}-`))
    .map((entry) => path.join(derivedDataRoot, entry, 'Build', 'Products'));

  const candidates = (
    await Promise.all(
      [localProducts, ...derivedDataProducts].map((products) =>
        findAppsInProductsAsync(products, `${name}.app`)
      )
    )
  ).flat();

  if (!candidates.length) {
    throw new Error(
      `Could not find a built app for ${name}. No ${name}.app is in ${localProducts} or in ` +
        `${path.join(derivedDataRoot, `${name}-*`, 'Build', 'Products')}. Build the app with ` +
        `\`npx expo run:ios\`, or pass its path with --app.`
    );
  }
  return candidates.reduce((newest, candidate) =>
    candidate.modifiedAt > newest.modifiedAt ? candidate : newest
  ).path;
}

function getXcodeProjectName(projectRoot: string): string {
  try {
    return path.basename(IOSConfig.Paths.getXcodeProjectPath(projectRoot), '.xcodeproj');
  } catch {
    throw new Error(
      `Could not find a built app to analyze because ${path.join(projectRoot, 'ios')} has no ` +
        `Xcode project. Run the command from the project root after \`npx expo run:ios\`, or ` +
        `pass the app with --app.`
    );
  }
}

async function findAppsInProductsAsync(
  productsDirectory: string,
  appName: string
): Promise<{ path: string; modifiedAt: number }[]> {
  const apps = await Promise.all(
    (await readDirectoryAsync(productsDirectory))
      .filter((configuration) => configuration.includes('-iphone'))
      .map(async (configuration) => {
        const appPath = path.join(productsDirectory, configuration, appName);
        const stat = await fs.stat(appPath).catch(() => null);
        return stat ? { path: appPath, modifiedAt: stat.mtimeMs } : null;
      })
  );
  return apps.filter((app) => app !== null);
}

async function isAnalyzerInstalledAsync(run: RunCommand): Promise<boolean> {
  try {
    return (await run('xcrun', ['--find', ANALYZER], 'ignore')) === 0;
  } catch {
    return false;
  }
}

async function readDirectoryAsync(directory: string): Promise<string[]> {
  return fs.readdir(directory).catch(() => []);
}

async function existsAsync(filePath: string): Promise<boolean> {
  return fs.access(filePath).then(
    () => true,
    () => false
  );
}
