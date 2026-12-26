import type { ScanStats } from 'expo-modules-macros';
import fs from 'fs';
import path from 'path';

import { scanPackage } from '../scanner/scan';
import { preserveDocComments, type DocCommentWarning } from './docComments';
import { isBindingIdentifier, isIdentifier } from './identifiers';
import {
  GENERATED_HEADER_PREFIX,
  renderSurface,
  typeName,
  type DeclarationCounts,
  type PackageManifest,
  type RenderedDeclaration,
  type RenderWarning,
  type TypegenTypeMapping,
} from './renderSurface';
import { parseTypeAnnotation } from './renderType';

/** Default path of the generated TypeScript file, relative to the package directory. */
export const DEFAULT_OUTPUT_PATH = path.join('src', 'native.types.ts');

const MODULE_CONFIG_FILENAME = 'expo-module.config.json';

export type TypegenConfig = {
  /** Path to the generated TypeScript file, relative to the package directory. */
  output?: string;
  /** Custom TypeScript type mappings for native types, keyed by their Swift spelling. */
  types?: Record<string, TypegenTypeMapping>;
};

export type GenerateTypesOptions = {
  /** The Expo module package to scan. Absolute. */
  packageDir: string;
  /**
   * The TypeScript file to write. Absolute. When omitted, uses `typegen.output` from
   * `expo-module.config.json`, or `src/native.types.ts`.
   */
  outputPath?: string;
  /** A scanner executable to use instead of the one shipped with the macros plugin. */
  scannerPath?: string;
  /** Report what a run would do without touching the file: `stale` instead of a write or removal. */
  check?: boolean;
};

export type GenerateTypesOutcome =
  /** The file was written with new content. */
  | { kind: 'written'; outputPath: string }
  /** The file already held exactly this content, so it was left untouched. */
  | { kind: 'unchanged'; outputPath: string }
  /** The package exports nothing and a file this tool generated earlier was removed. */
  | { kind: 'removed'; outputPath: string }
  /** The package exports nothing and there was no generated file to remove. */
  | { kind: 'empty' }
  /** With `check`: the file is missing, outdated, or no longer needed, and a run would write or remove it. */
  | { kind: 'stale'; outputPath: string; expected: 'written' | 'removed' };

export type GenerateTypesWarning = RenderWarning | DocCommentWarning;

export type GenerateTypesResult = {
  outcome: GenerateTypesOutcome;
  warnings: GenerateTypesWarning[];
  stats: ScanStats;
  /** Declarations written, per kind; skipped ones are not counted. */
  counts: DeclarationCounts;
  /** The declarations written, in file order. Empty when the package exports nothing. */
  declarations: RenderedDeclaration[];
};

/**
 * Scans one Expo module package for its JS-exported native types and writes them as a single
 * TypeScript file, leaving the file untouched when it already holds that content. Nothing is
 * written when the package exports no types; a file this tool generated on an earlier run is
 * removed then, so no stale declarations stay behind. The output file is only ever replaced or
 * removed when it carries this tool's header, so a hand-written file at the same path is never
 * lost. The doc comments of a file this tool generated stay above the declarations and members of
 * the same names. With `check`, the file is not touched at all and a pending write or removal is
 * reported as `stale`.
 */
export async function generateTypes({
  packageDir,
  outputPath,
  scannerPath,
  check = false,
}: GenerateTypesOptions): Promise<GenerateTypesResult> {
  const config = await readTypegenConfig(packageDir);
  const resolvedOutputPath =
    outputPath ?? path.resolve(packageDir, config.output ?? DEFAULT_OUTPUT_PATH);
  const { exports: surface, stats } = await scanPackage(packageDir, { binaryPath: scannerPath });
  const rendered = renderSurface(surface, await readManifest(packageDir), { types: config.types });
  const existing = await readExisting(resolvedOutputPath);
  const { source, warnings } =
    existing.kind === 'owned'
      ? preserveDocComments(rendered.source, existing.content, resolvedOutputPath)
      : { source: rendered.source, warnings: [] };
  const outcome = await settle(resolvedOutputPath, source, existing, check);
  return {
    outcome,
    warnings: [...rendered.warnings, ...warnings],
    stats,
    counts: rendered.counts,
    declarations: rendered.declarations,
  };
}

/** Applies the rendered source to the file on disk, or with `check` only says what that would do. */
async function settle(
  outputPath: string,
  source: string | null,
  existing: ExistingFile,
  check: boolean
): Promise<GenerateTypesOutcome> {
  if (source === null) {
    if (existing.kind !== 'owned') {
      return { kind: 'empty' };
    }
    if (check) {
      return { kind: 'stale', outputPath, expected: 'removed' };
    }
    await fs.promises.unlink(outputPath);
    return { kind: 'removed', outputPath };
  }
  if (existing.kind === 'foreign') {
    throw new Error(
      `Refusing to overwrite ${outputPath}: the file was not generated by expo-modules-cli, since it ` +
        `does not start with the generated-file header. Move or rename that file, set ` +
        `"typegen.output" in ${MODULE_CONFIG_FILENAME}, or pass another output path with --out.`
    );
  }
  if (existing.kind === 'owned' && existing.content === source) {
    return { kind: 'unchanged', outputPath };
  }
  if (check) {
    return { kind: 'stale', outputPath, expected: 'written' };
  }
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.promises.writeFile(outputPath, source);
  return { kind: 'written', outputPath };
}

/** Reads the name of the package from its `package.json`. Throws when the file is not valid JSON. */
async function readManifest(packageDir: string): Promise<PackageManifest> {
  const manifestPath = path.join(packageDir, 'package.json');
  try {
    const name: unknown = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'))?.name;
    return { path: manifestPath, name: typeof name === 'string' && name.trim() ? name : null };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { path: manifestPath, name: null };
    }
    throw new Error(
      `Could not read the name of the package from ${manifestPath}: ${(error as Error).message}. ` +
        'Fix the file, so the generated file can export the native package under that name.',
      { cause: error }
    );
  }
}

type ExistingFile =
  | { kind: 'absent' }
  /** A file this tool generated, with its current content. */
  | { kind: 'owned'; content: string }
  /** Anyone else's file. */
  | { kind: 'foreign' };

/** Reads the file at `outputPath` and says whose it is. Throws when it exists but cannot be read. */
async function readExisting(outputPath: string): Promise<ExistingFile> {
  try {
    const content = await fs.promises.readFile(outputPath, 'utf8');
    return content.startsWith(GENERATED_HEADER_PREFIX)
      ? { kind: 'owned', content }
      : { kind: 'foreign' };
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') {
      return { kind: 'absent' };
    }
    throw new Error(
      `Could not read ${outputPath} (${code ?? message}). The output path must be a ` +
        `readable file, so check that it is not a directory and that you have permission to read ` +
        `it, or set another path with "typegen.output" in ${MODULE_CONFIG_FILENAME} or --out.`,
      { cause: error }
    );
  }
}

/**
 * Reads the `typegen` section from `expo-module.config.json` in `packageDir`. Returns an empty
 * config when the file or the section is absent. Throws when the file cannot be read, is not valid
 * JSON, or has an invalid `typegen` configuration.
 */
async function readTypegenConfig(packageDir: string): Promise<TypegenConfig> {
  const configPath = path.join(packageDir, MODULE_CONFIG_FILENAME);
  let text: string;
  try {
    text = await fs.promises.readFile(configPath, 'utf8');
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') {
      return {};
    }
    throw new Error(
      `Could not read ${configPath} (${code ?? message}). Check that the file is readable.`,
      { cause: error }
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `Could not read the typegen config from ${configPath}: ${(error as Error).message}. ` +
        'Fix the file.',
      { cause: error }
    );
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Invalid config in ${configPath}: expected a JSON object. Fix the file.`);
  }
  const typegen = parsed.typegen;
  if (typegen === undefined) {
    return {};
  }
  if (!isPlainObject(typegen)) {
    throw new Error(
      `Invalid "typegen" config in ${configPath}: expected an object such as ` +
        '{ "output": "src/native.types.ts" }. Fix the file.'
    );
  }
  const output = typegen.output;
  if (output !== undefined) {
    if (typeof output !== 'string' || !output.trim() || output !== output.trim()) {
      throw new Error(
        `Invalid "typegen.output" in ${configPath}: expected a non-empty file path relative to ` +
          'the package directory without leading or trailing whitespace. Fix the file.'
      );
    }
    if (path.isAbsolute(output)) {
      throw new Error(
        `Invalid "typegen.output" in ${configPath}: "${output}" must be a relative path inside ` +
          'the package directory, not an absolute path. Fix the file.'
      );
    }
    const resolvedPackageDir = path.resolve(packageDir);
    const resolvedOutput = path.resolve(resolvedPackageDir, output);
    const relative = path.relative(resolvedPackageDir, resolvedOutput);
    if (
      !relative ||
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      throw new Error(
        `Invalid "typegen.output" in ${configPath}: "${output}" must resolve to a file inside ` +
          'the package directory. Fix the file.'
      );
    }
  }
  const types =
    typegen.types !== undefined ? parseTypesConfig(typegen.types, configPath) : undefined;
  return {
    ...(output !== undefined ? { output } : {}),
    ...(types !== undefined ? { types } : {}),
  };
}

function parseTypesConfig(raw: unknown, configPath: string): Record<string, TypegenTypeMapping> {
  if (!isPlainObject(raw)) {
    throw new Error(
      `Invalid "typegen.types" config in ${configPath}: expected an object mapping native type ` +
        'names to TypeScript types. Fix the file.'
    );
  }
  const result: Record<string, TypegenTypeMapping> = Object.create(null);
  for (const [key, value] of Object.entries(raw)) {
    if (!key.trim() || key !== key.trim()) {
      throw new Error(
        `Invalid "typegen.types" key in ${configPath}: native type names must be non-empty ` +
          'strings without leading or trailing whitespace. Fix the file.'
      );
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed || value !== trimmed) {
        throw new Error(
          `Invalid "typegen.types.${key}" in ${configPath}: expected a non-empty TypeScript type ` +
            'string without leading or trailing whitespace, or an object with "from". Fix the file.'
        );
      }
      if (!parseTypeAnnotation(trimmed)) {
        throw new Error(
          `Invalid "typegen.types.${key}" in ${configPath}: "${value}" is not a valid TypeScript ` +
            'type expression. Fix the file.'
        );
      }
      result[key] = trimmed;
      continue;
    }
    if (!isPlainObject(value)) {
      throw new Error(
        `Invalid "typegen.types.${key}" in ${configPath}: expected a TypeScript type string or ` +
          'an object such as { "from": "expo-image", "name": "ImageRef" }. Fix the file.'
      );
    }
    if (typeof value.from !== 'string' || !value.from.trim() || value.from !== value.from.trim()) {
      throw new Error(
        `Invalid "typegen.types.${key}.from" in ${configPath}: expected a non-empty module ` +
          'specifier without leading or trailing whitespace. Fix the file.'
      );
    }
    let exported: string;
    if (value.name !== undefined) {
      if (typeof value.name !== 'string' || !isIdentifier(value.name)) {
        throw new Error(
          `Invalid "typegen.types.${key}.name" in ${configPath}: expected a valid TypeScript ` +
            'identifier. Fix the file.'
        );
      }
      exported = value.name;
    } else {
      exported = typeName(key);
      if (!isIdentifier(exported)) {
        throw new Error(
          `Invalid "typegen.types.${key}" in ${configPath}: "name" is required because ` +
            `'${exported}' is not a valid TypeScript identifier. Fix the file.`
        );
      }
    }
    if (value.as !== undefined) {
      if (typeof value.as !== 'string' || !isBindingIdentifier(value.as)) {
        throw new Error(
          `Invalid "typegen.types.${key}.as" in ${configPath}: expected a valid non-reserved ` +
            'TypeScript identifier. Fix the file.'
        );
      }
    } else if (!isBindingIdentifier(exported)) {
      throw new Error(
        `Invalid "typegen.types.${key}" in ${configPath}: "as" is required because '${exported}' ` +
          'is a reserved word and cannot be imported without an alias. Fix the file.'
      );
    }
    result[key] = {
      from: value.from,
      ...(value.name !== undefined ? { name: value.name } : {}),
      ...(value.as !== undefined ? { as: value.as } : {}),
    };
  }
  return result;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
