import type { ScanStats } from 'expo-modules-macros';
import fs from 'fs';
import path from 'path';

import { scanPackage } from '../scanner/scan';
import {
  DEFAULT_OUTPUT_PATH as DEFAULT_TYPES_PATH,
  readExisting,
  readTypegenConfig,
  settle,
  type GenerateTypesOutcome as GenerateMocksOutcome,
} from './generateTypes';
import { renderMocks, type MockCounts } from './renderMocks';
import { renderSurface, type RenderWarning } from './renderSurface';

export type { GenerateMocksOutcome };

export type GenerateMocksOptions = {
  /** The Expo module package to scan. Absolute. */
  packageDir: string;
  /** The file of the generated mocks to write. Absolute. */
  outputPath: string;
  /**
   * The file of the generated types, which the mocks import their types from. Absolute. When omitted,
   * uses `typegen.output` from `expo-module.config.json`, or `src/package.generated.ts`, like
   * `generateTypes`.
   */
  typesPath?: string;
  /** A scanner executable to use instead of the one shipped with the macros plugin. */
  scannerPath?: string;
  /** Report what a run would do without touching the files: `stale` instead of a write or removal. */
  check?: boolean;
};

/**
 * What happened to `mocks/native.ts`, the file that jest-expo loads, which exports the generated mocks
 * and the changes to them that the author writes by hand.
 */
export type MocksEntryOutcome =
  /** The file was missing, so it was created. */
  | { kind: 'created'; entryPath: string }
  /** With `check`: the file is missing, and a run would create it. */
  | { kind: 'missing'; entryPath: string }
  /** The file exists, or the package has nothing to mock. */
  | { kind: 'unchanged'; entryPath: string };

export type GenerateMocksResult = {
  outcome: GenerateMocksOutcome;
  entry: MocksEntryOutcome;
  warnings: RenderWarning[];
  stats: ScanStats;
  /** Mocks written, per kind. */
  counts: MockCounts;
  /** The file of the generated types that the mocks import their types from. Absolute. */
  typesPath: string;
  /** Whether the mocks import their types from the file of the generated types, which doesn't exist. */
  missingTypesFile: boolean;
};

/** The file that jest-expo loads, relative to the package directory, without its extension. */
const ENTRY_PATH = path.join('mocks', 'native');

/** The extensions that jest-expo resolves `mocks/native` with. */
const ENTRY_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'];

/**
 * Scans one Expo module package for its JS-exported native API and writes its Jest mocks as a single
 * TypeScript file, with the same rules as `generateTypes`: the file is only ever replaced or removed
 * when it carries this tool's header, it's left untouched when it already holds the content, and it's
 * removed when the package exports nothing to mock. When the package has mocks but no `mocks/native`
 * file, the file is created once to export the generated mocks. It's never changed after that, so the
 * author can override the mocks in it.
 */
export async function generateMocks({
  packageDir,
  outputPath,
  typesPath,
  scannerPath,
  check = false,
}: GenerateMocksOptions): Promise<GenerateMocksResult> {
  const config = await readTypegenConfig(packageDir);
  const resolvedTypesPath =
    typesPath ?? path.resolve(packageDir, config.output ?? DEFAULT_TYPES_PATH);
  const { exports: surface, stats } = await scanPackage(packageDir, { binaryPath: scannerPath });
  const { scope } = renderSurface(surface, { types: config.types });
  const rendered = renderMocks(scope, {
    typesModule: moduleSpecifier(path.dirname(outputPath), resolvedTypesPath),
  });
  const existing = await readExisting(outputPath);
  const outcome = await settle(outputPath, rendered.source, existing, check);
  const entry = await settleEntry(packageDir, outputPath, rendered.source !== null, check);
  return {
    outcome,
    entry,
    warnings: rendered.warnings,
    stats,
    counts: rendered.counts,
    typesPath: resolvedTypesPath,
    missingTypesFile: rendered.importsTypes && !fs.existsSync(resolvedTypesPath),
  };
}

/** Creates `mocks/native.ts` when the package has mocks and no `mocks/native` file or folder. */
async function settleEntry(
  packageDir: string,
  outputPath: string,
  hasMocks: boolean,
  check: boolean
): Promise<MocksEntryOutcome> {
  const entryBase = path.join(packageDir, ENTRY_PATH);
  // Like jest-expo, which resolves `mocks/native` as a file or as a folder with an index file.
  const existingPath = [
    ...ENTRY_EXTENSIONS.map((extension) => entryBase + extension),
    ...ENTRY_EXTENSIONS.map((extension) => path.join(entryBase, `index${extension}`)),
  ].find((file) => fs.existsSync(file));
  const entryPath = existingPath ?? `${entryBase}.ts`;
  if (existingPath || !hasMocks) {
    return { kind: 'unchanged', entryPath };
  }
  if (check) {
    return { kind: 'missing', entryPath };
  }
  const generated = moduleSpecifier(path.dirname(entryPath), outputPath);
  await fs.promises.mkdir(path.dirname(entryPath), { recursive: true });
  await fs.promises.writeFile(
    entryPath,
    `// The Jest mocks of the native API of this package, which jest-expo loads. To change a generated\n` +
      `// mock, export a subclass of it with the same name, or a \`views\` object with other views.\n` +
      `export * from '${generated}';\n`
  );
  return { kind: 'created', entryPath };
}

/** The specifier that a file in `fromDir` imports `file` with: relative, without the extension. */
function moduleSpecifier(fromDir: string, file: string): string {
  const relative = path
    .relative(fromDir, file)
    .replace(/\.(d\.)?[cm]?[jt]sx?$/, '')
    .split(path.sep)
    .join('/');
  return relative.startsWith('../') ? relative : `./${relative}`;
}
