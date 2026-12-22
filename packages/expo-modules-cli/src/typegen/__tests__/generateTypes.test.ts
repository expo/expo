import { SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION } from 'expo-modules-macros';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { generateTypes } from '../generateTypes';

// The scanned paths are not real packages, so scan with the macros this CLI is developed against.
jest.mock('../../scanner/resolveMacros', () => ({
  ...jest.requireActual('../../scanner/resolveMacros'),
  resolveMacros: () => jest.requireActual('expo-modules-macros'),
}));

const sampleScan = {
  schemaVersion: SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION,
  exports: {
    records: [
      {
        name: 'Options',
        file: '/pkg/ios/Demo.swift',
        properties: [
          {
            name: 'quality',
            type: { kind: 'primitive', name: 'Double', typeof: 'number' },
            optional: false,
            required: false,
          },
        ],
      },
    ],
    sharedObjects: [
      {
        name: 'VideoPlayer',
        jsName: 'Player',
        file: '/pkg/ios/Demo.swift',
        events: [],
        initializer: {
          parameters: [
            {
              label: 'options',
              name: 'options',
              type: { kind: 'ref', name: 'Options', typeof: 'object' },
              optional: false,
            },
          ],
          platforms: [{ name: 'iOS' }],
        },
        functions: [],
        properties: [],
      },
    ],
    classes: [],
    modules: [
      {
        name: 'MyModule',
        jsName: 'MyModule',
        file: '/pkg/ios/Demo.swift',
        events: [],
        functions: [],
        properties: [
          {
            name: 'status',
            jsName: 'status',
            type: { kind: 'ref', name: 'PlaybackStatus', typeof: 'object' },
            readonly: true,
            static: false,
          },
        ],
      },
    ],
    enums: [],
    unions: [],
    views: [],
  },
  stats: { durationMs: 1.5, filesParsed: 1, filesScanned: 3 },
};

const emptyScan = {
  schemaVersion: SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION,
  exports: {
    records: [],
    sharedObjects: [],
    classes: [],
    modules: [],
    enums: [],
    unions: [],
    views: [],
  },
  stats: { durationMs: 0.5, filesParsed: 0, filesScanned: 0 },
};

type FakeScanner = { stdout?: string; stderr?: string; exitCode?: number };

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-modules-cli-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/**
 * Writes an executable Node script standing in for the Swift scanner. It records its arguments to
 * `args.json` next to itself, then prints the given output and exits with the given code.
 */
function writeFakeScanner({ stdout = '', stderr = '', exitCode = 0 }: FakeScanner): string {
  const scannerPath = path.join(tmpDir, 'fake-scanner');
  const argsPath = path.join(tmpDir, 'args.json');
  fs.writeFileSync(
    scannerPath,
    [
      '#!/usr/bin/env node',
      `require('fs').writeFileSync(${JSON.stringify(argsPath)}, JSON.stringify(process.argv.slice(2)));`,
      `process.stdout.write(${JSON.stringify(stdout)});`,
      `process.stderr.write(${JSON.stringify(stderr)});`,
      `process.exitCode = ${exitCode};`,
      '',
    ].join('\n'),
    { mode: 0o755 }
  );
  return scannerPath;
}

function readScannerArgs(): string[] {
  return JSON.parse(fs.readFileSync(path.join(tmpDir, 'args.json'), 'utf8'));
}

describe(generateTypes, () => {
  it('scans the package directory and writes every declaration to the output file', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const packageDir = path.join(tmpDir, 'pkg');
    const outputPath = path.join(packageDir, 'src', 'native.types.ts');

    const result = await generateTypes({ packageDir, outputPath, scannerPath });

    expect(readScannerArgs()).toEqual(['scan-exports', '--', packageDir]);
    expect(result.outcome).toEqual({ kind: 'written', outputPath });
    expect(result.declarations.map((d) => `${d.kind} ${d.name}`)).toEqual([
      'record Options',
      'shared object Player',
      'module MyModule',
    ]);
    expect(result.counts).toEqual({
      modules: 1,
      sharedObjects: 1,
      classes: 0,
      records: 1,
      enums: 0,
      unions: 0,
      views: 0,
    });
    expect(result.stats).toEqual(sampleScan.stats);
    expect(result.warnings).toEqual([
      {
        kind: 'unknown',
        file: '/pkg/ios/Demo.swift',
        location: 'MyModule.status',
        message: "unresolved type 'PlaybackStatus' rendered as unknown",
      },
    ]);
    const source = fs.readFileSync(outputPath, 'utf8');
    expect(source).toContain("import type { NativeModule, SharedObject } from 'expo';");
    expect(source).toContain('export type Options = {');
    expect(source).toContain('export declare class Player extends SharedObject {');
    expect(source).toContain('constructor(options: Options);');
    expect(source).toContain('readonly status: unknown;');
  });

  it('exports the native package under the name in package.json', async () => {
    const scan = {
      ...sampleScan,
      exports: {
        ...sampleScan.exports,
        modules: [{ ...sampleScan.exports.modules[0], accessLevel: 'public' }],
      },
    };
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(scan) });
    const packageDir = path.join(tmpDir, 'pkg');
    const outputPath = path.join(packageDir, 'src', 'native.types.ts');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'expo-demo' }));

    await generateTypes({ packageDir, outputPath, scannerPath });

    expect(fs.readFileSync(outputPath, 'utf8')).toContain(
      "export default requireOptionalNative<NativePackage>('expo-demo');"
    );
  });

  it.each([
    ['is null', 'null'],
    ['has a name of only spaces', JSON.stringify({ name: ' ' })],
  ])('skips the default export when package.json %s', async (_, manifest) => {
    const scan = {
      ...sampleScan,
      exports: {
        ...sampleScan.exports,
        modules: [{ ...sampleScan.exports.modules[0], accessLevel: 'public' }],
      },
    };
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(scan) });
    const packageDir = path.join(tmpDir, 'pkg');
    const outputPath = path.join(packageDir, 'src', 'native.types.ts');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(path.join(packageDir, 'package.json'), manifest);

    const result = await generateTypes({ packageDir, outputPath, scannerPath });

    expect(fs.readFileSync(outputPath, 'utf8')).not.toContain('export default');
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ file: path.join(packageDir, 'package.json'), location: 'name' })
    );
  });

  it('explains a package.json that is not valid JSON', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const packageDir = path.join(tmpDir, 'pkg');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(path.join(packageDir, 'package.json'), '{ "name": ');

    await expect(
      generateTypes({ packageDir, outputPath: path.join(packageDir, 'out.ts'), scannerPath })
    ).rejects.toThrow(
      `Could not read the name of the package from ${path.join(packageDir, 'package.json')}:`
    );
  });

  it('counts the declarations it rendered, not the ones it skipped', async () => {
    const scan = {
      ...sampleScan,
      exports: {
        ...sampleScan.exports,
        modules: [
          sampleScan.exports.modules[0],
          { ...sampleScan.exports.modules[0], name: 'Twin', properties: [] },
        ],
      },
    };
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(scan) });
    const outputPath = path.join(tmpDir, 'pkg', 'src', 'native.types.ts');

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.counts.modules).toBe(1);
    expect(result.warnings).toContainEqual({
      kind: 'skipped',
      file: '/pkg/ios/Demo.swift',
      location: 'Twin',
      message:
        "another declaration already uses the TypeScript name 'MyModule', so this one was skipped",
    });
  });

  it('keeps declarations no module references, since ownership is not tracked', async () => {
    const scan = {
      ...sampleScan,
      exports: {
        ...sampleScan.exports,
        modules: [
          { ...sampleScan.exports.modules[0], jsName: 'A', properties: [] },
          { ...sampleScan.exports.modules[0], name: 'B', jsName: 'B', properties: [] },
        ],
      },
    };
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(scan) });
    const outputPath = path.join(tmpDir, 'pkg', 'src', 'native.types.ts');

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.warnings).toEqual([]);
    const source = fs.readFileSync(outputPath, 'utf8');
    expect(source).toContain('export declare class Player extends SharedObject {');
    expect(source).toContain('export declare class A extends NativeModule {}');
    expect(source).toContain('export declare class B extends NativeModule {}');
  });

  it('accepts scanner output larger than the default child process buffer', async () => {
    const padded = { ...sampleScan, padding: 'x'.repeat(2 * 1024 * 1024) };
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(padded) });
    const outputPath = path.join(tmpDir, 'pkg', 'src', 'native.types.ts');

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.outcome).toEqual({ kind: 'written', outputPath });
  });

  it('overwrites a file it generated before', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const outputPath = path.join(tmpDir, 'native.types.ts');
    fs.writeFileSync(
      outputPath,
      '// @generated by expo-modules-cli. Do not edit by hand.\nexport type Old = 1;\n'
    );

    await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(fs.readFileSync(outputPath, 'utf8')).not.toContain('Old');
  });

  it('keeps the doc comments written in the file it generated before', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const outputPath = path.join(tmpDir, 'native.types.ts');
    await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });
    const documented = fs
      .readFileSync(outputPath, 'utf8')
      .replace('export declare class Player', '/** Plays a video. */\nexport declare class Player')
      .replace('  readonly status', '  /**\n   * The current status.\n   */\n  readonly status');
    fs.writeFileSync(outputPath, documented);

    const checked = await generateTypes({
      packageDir: tmpDir,
      outputPath,
      scannerPath,
      check: true,
    });
    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(checked.outcome).toEqual({ kind: 'unchanged', outputPath });
    expect(result.outcome).toEqual({ kind: 'unchanged', outputPath });
    expect(fs.readFileSync(outputPath, 'utf8')).toBe(documented);
  });

  it('warns about the doc comments of declarations it no longer generates', async () => {
    const outputPath = path.join(tmpDir, 'native.types.ts');
    await generateTypes({
      packageDir: tmpDir,
      outputPath,
      scannerPath: writeFakeScanner({ stdout: JSON.stringify(sampleScan) }),
    });
    fs.writeFileSync(
      outputPath,
      fs
        .readFileSync(outputPath, 'utf8')
        .replace('  readonly status', '  /** The current status. */\n  readonly status')
    );
    const scan = {
      ...sampleScan,
      exports: {
        ...sampleScan.exports,
        modules: [{ ...sampleScan.exports.modules[0], properties: [] }],
      },
    };

    const result = await generateTypes({
      packageDir: tmpDir,
      outputPath,
      scannerPath: writeFakeScanner({ stdout: JSON.stringify(scan) }),
    });

    expect(result.warnings).toEqual([
      expect.objectContaining({ kind: 'dropped', file: outputPath, location: 'MyModule.status' }),
    ]);
    expect(fs.readFileSync(outputPath, 'utf8')).not.toContain('The current status.');
  });

  it('refuses to overwrite a file it did not generate', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const outputPath = path.join(tmpDir, 'native.types.ts');
    fs.writeFileSync(outputPath, 'export type Mine = 1;\n');

    await expect(generateTypes({ packageDir: tmpDir, outputPath, scannerPath })).rejects.toThrow(
      /was not generated by/
    );
    expect(fs.readFileSync(outputPath, 'utf8')).toBe('export type Mine = 1;\n');
  });

  it('explains an output path that cannot be read, such as a directory', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const outputPath = path.join(tmpDir, 'a-directory');
    fs.mkdirSync(outputPath);

    await expect(generateTypes({ packageDir: tmpDir, outputPath, scannerPath })).rejects.toThrow(
      /Could not read .*a-directory.*EISDIR/
    );
  });

  it('keeps the original read error as the cause of the explanation', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const outputPath = path.join(tmpDir, 'a-directory');
    fs.mkdirSync(outputPath);

    const error: Error = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath }).catch(
      (e) => e
    );

    expect(error.message).toMatch(/^Could not read/);
    expect((error.cause as NodeJS.ErrnoException).code).toBe('EISDIR');
  });

  it('writes nothing when the package exports no types', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(emptyScan) });
    const outputPath = path.join(tmpDir, 'pkg', 'src', 'native.types.ts');

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.outcome).toEqual({ kind: 'empty' });
    expect(result.counts).toEqual({
      modules: 0,
      sharedObjects: 0,
      classes: 0,
      records: 0,
      enums: 0,
      unions: 0,
      views: 0,
    });
    expect(fs.existsSync(outputPath)).toBe(false);
  });

  it('rejects with the scanner diagnostics when the scanner fails', async () => {
    const scannerPath = writeFakeScanner({
      stderr: "error: unknown subcommand 'scan-exports'\n",
      exitCode: 2,
    });

    await expect(
      generateTypes({ packageDir: tmpDir, outputPath: path.join(tmpDir, 'out.ts'), scannerPath })
    ).rejects.toThrow("unknown subcommand 'scan-exports'");
  });

  it('explains that the scanner is a macOS binary when it cannot be executed', async () => {
    // A directory cannot be executed on any platform: macOS reports ENOEXEC and Linux EACCES.
    await expect(
      generateTypes({
        packageDir: tmpDir,
        outputPath: path.join(tmpDir, 'out.ts'),
        scannerPath: tmpDir,
      })
    ).rejects.toThrow(/did not produce a report/);
  });

  it('rejects when the scanner output is not the expected JSON', async () => {
    const scannerPath = writeFakeScanner({ stdout: 'not json' });

    await expect(
      generateTypes({ packageDir: tmpDir, outputPath: path.join(tmpDir, 'out.ts'), scannerPath })
    ).rejects.toThrow(/did not produce a report/);
  });

  it('removes a file it generated before when the package no longer exports any types', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(emptyScan) });
    const outputPath = path.join(tmpDir, 'native.types.ts');
    fs.writeFileSync(
      outputPath,
      '// @generated by expo-modules-cli. Do not edit by hand.\nexport type Old = 1;\n'
    );

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.outcome).toEqual({ kind: 'removed', outputPath });
    expect(fs.existsSync(outputPath)).toBe(false);
  });

  it('leaves a file it did not generate alone when the package exports no types', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(emptyScan) });
    const outputPath = path.join(tmpDir, 'native.types.ts');
    fs.writeFileSync(outputPath, 'export type Mine = 1;\n');

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.outcome).toEqual({ kind: 'empty' });
    expect(fs.readFileSync(outputPath, 'utf8')).toBe('export type Mine = 1;\n');
  });

  it('reports a file whose content is already current as unchanged and leaves it untouched', async () => {
    const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
    const outputPath = path.join(tmpDir, 'native.types.ts');
    await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });
    const past = new Date(2020, 0, 1);
    fs.utimesSync(outputPath, past, past);

    const result = await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

    expect(result.outcome).toEqual({ kind: 'unchanged', outputPath });
    expect(fs.statSync(outputPath).mtime).toEqual(past);
  });

  describe('with check', () => {
    it('reports an up-to-date file', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const outputPath = path.join(tmpDir, 'native.types.ts');
      await generateTypes({ packageDir: tmpDir, outputPath, scannerPath });

      const result = await generateTypes({
        packageDir: tmpDir,
        outputPath,
        scannerPath,
        check: true,
      });

      expect(result.outcome).toEqual({ kind: 'unchanged', outputPath });
    });

    it('reports a file with outdated content as stale and does not rewrite it', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const outputPath = path.join(tmpDir, 'native.types.ts');
      const old = '// @generated by expo-modules-cli. Do not edit by hand.\nexport type Old = 1;\n';
      fs.writeFileSync(outputPath, old);

      const result = await generateTypes({
        packageDir: tmpDir,
        outputPath,
        scannerPath,
        check: true,
      });

      expect(result.outcome).toEqual({ kind: 'stale', outputPath, expected: 'written' });
      expect(fs.readFileSync(outputPath, 'utf8')).toBe(old);
    });

    it('reports a missing file as stale and does not create it', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const outputPath = path.join(tmpDir, 'pkg', 'src', 'native.types.ts');

      const result = await generateTypes({
        packageDir: tmpDir,
        outputPath,
        scannerPath,
        check: true,
      });

      expect(result.outcome).toEqual({ kind: 'stale', outputPath, expected: 'written' });
      expect(fs.existsSync(outputPath)).toBe(false);
    });

    it('reports a generated file the package no longer needs as stale and keeps it', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(emptyScan) });
      const outputPath = path.join(tmpDir, 'native.types.ts');
      const old = '// @generated by expo-modules-cli. Do not edit by hand.\nexport type Old = 1;\n';
      fs.writeFileSync(outputPath, old);

      const result = await generateTypes({
        packageDir: tmpDir,
        outputPath,
        scannerPath,
        check: true,
      });

      expect(result.outcome).toEqual({ kind: 'stale', outputPath, expected: 'removed' });
      expect(fs.readFileSync(outputPath, 'utf8')).toBe(old);
    });

    it('still refuses a file it did not generate', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const outputPath = path.join(tmpDir, 'native.types.ts');
      fs.writeFileSync(outputPath, 'export type Mine = 1;\n');

      await expect(
        generateTypes({ packageDir: tmpDir, outputPath, scannerPath, check: true })
      ).rejects.toThrow('Refusing to overwrite');
    });
  });

  describe('output path resolution', () => {
    it('writes to src/native.types.ts by default when outputPath is omitted', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      fs.mkdirSync(packageDir);

      const result = await generateTypes({ packageDir, scannerPath });

      const expectedPath = path.join(packageDir, 'src', 'native.types.ts');
      expect(result.outcome).toEqual({ kind: 'written', outputPath: expectedPath });
      expect(fs.existsSync(expectedPath)).toBe(true);
    });

    it('reads typegen.output from expo-module.config.json when outputPath is omitted', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(
        path.join(packageDir, 'expo-module.config.json'),
        JSON.stringify({
          platforms: ['apple', 'android'],
          typegen: { output: 'src/app-metrics/native.types.ts' },
        })
      );

      const result = await generateTypes({ packageDir, scannerPath });

      const expectedPath = path.join(packageDir, 'src', 'app-metrics', 'native.types.ts');
      expect(result.outcome).toEqual({ kind: 'written', outputPath: expectedPath });
      expect(fs.existsSync(expectedPath)).toBe(true);
    });

    it.each([
      ['has no typegen field', { platforms: ['apple'] }],
      ['has an empty typegen object', { typegen: {} }],
    ])('falls back to src/native.types.ts when expo-module.config.json %s', async (_, config) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(path.join(packageDir, 'expo-module.config.json'), JSON.stringify(config));

      const result = await generateTypes({ packageDir, scannerPath });

      const expectedPath = path.join(packageDir, 'src', 'native.types.ts');
      expect(result.outcome).toEqual({ kind: 'written', outputPath: expectedPath });
      expect(fs.existsSync(expectedPath)).toBe(true);
    });

    it('prefers an explicit outputPath over typegen.output in expo-module.config.json', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const explicitPath = path.join(packageDir, 'src', 'override.ts');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(
        path.join(packageDir, 'expo-module.config.json'),
        JSON.stringify({ typegen: { output: 'src/from-config.ts' } })
      );

      const result = await generateTypes({ packageDir, outputPath: explicitPath, scannerPath });

      expect(result.outcome).toEqual({ kind: 'written', outputPath: explicitPath });
      expect(fs.existsSync(explicitPath)).toBe(true);
      expect(fs.existsSync(path.join(packageDir, 'src', 'from-config.ts'))).toBe(false);
    });

    it('explains an expo-module.config.json that is not valid JSON before scanning', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, '{ "typegen": ');

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Could not read the typegen config from ${configPath}:`
      );
      expect(fs.existsSync(path.join(tmpDir, 'args.json'))).toBe(false);
    });

    it.each([
      ['null', 'null'],
      ['an array', '[]'],
    ])('explains an expo-module.config.json whose root is %s', async (_, raw) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, raw);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid config in ${configPath}: expected a JSON object`
      );
    });

    it.each([
      ['a string', '"src/native.ts"'],
      ['null', 'null'],
      ['an array', '[]'],
    ])('explains a typegen field in expo-module.config.json that is %s', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": ${value}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen" config in ${configPath}:`
      );
    });

    it.each([
      ['empty', '""'],
      ['only spaces', '"   "'],
      ['padded with leading whitespace', '" src/out.ts"'],
      ['padded with trailing whitespace', '"src/out.ts "'],
      ['an absolute path', '"/tmp/out.ts"'],
      ['a path escaping the package directory', '"../outside.ts"'],
      ['a nested path escaping the package directory', '"src/../../outside.ts"'],
      ['the package directory itself', '"."'],
      ['the package directory with a trailing slash', '"./"'],
      ['a number', '42'],
      ['null', 'null'],
    ])('explains a typegen.output in expo-module.config.json that is %s', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"output": ${value}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.output" in ${configPath}:`
      );
      expect(fs.existsSync(path.join(tmpDir, 'args.json'))).toBe(false);
    });

    it('explains an expo-module.config.json that cannot be read and keeps the cause', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(configPath, { recursive: true });

      const error: Error = await generateTypes({ packageDir, scannerPath }).catch((e) => e);

      expect(error.message).toMatch(
        new RegExp(`^Could not read .*expo-module\\.config\\.json.*EISDIR`)
      );
      expect((error.cause as NodeJS.ErrnoException).code).toBe('EISDIR');
    });
  });

  describe('custom type mappings in expo-module.config.json', () => {
    it('reads typegen.types from expo-module.config.json even when outputPath is explicit', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const outputPath = path.join(packageDir, 'src', 'custom.ts');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(
        path.join(packageDir, 'expo-module.config.json'),
        JSON.stringify({
          typegen: {
            types: {
              PlaybackStatus: { from: './types', name: 'Status' },
            },
          },
        })
      );

      const result = await generateTypes({ packageDir, outputPath, scannerPath });

      expect(result.warnings).toEqual([]);
      const source = fs.readFileSync(outputPath, 'utf8');
      expect(source).toContain("import type { Status } from './types';");
      expect(source).toContain('readonly status: Status;');
    });

    it.each([
      ['a string', '"CGPoint"'],
      ['null', 'null'],
      ['an array', '[]'],
    ])('explains a typegen.types field that is %s before scanning', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"types": ${value}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types" config in ${configPath}:`
      );
      expect(fs.existsSync(path.join(tmpDir, 'args.json'))).toBe(false);
    });

    it('explains an empty key in typegen.types', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, JSON.stringify({ typegen: { types: { '  ': 'string' } } }));

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types" key in ${configPath}:`
      );
    });

    it.each([
      ['an empty string', '""'],
      ['only spaces', '"   "'],
      ['a number', '42'],
      ['null', 'null'],
      ['an array', '[]'],
    ])('explains a typegen.types entry that is %s', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"types": {"CGPoint": ${value}}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.CGPoint" in ${configPath}:`
      );
    });

    it.each([
      ['missing', '{}'],
      ['empty', '{"from": ""}'],
      ['only spaces', '{"from": "   "}'],
      ['a number', '{"from": 123}'],
    ])('explains a typegen.types object entry whose from is %s', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"types": {"ImageRef": ${value}}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.ImageRef.from" in ${configPath}:`
      );
    });

    it.each([
      ['not a valid identifier', '{"from": "expo-image", "name": "Image<T>"}'],
      ['empty', '{"from": "expo-image", "name": ""}'],
      ['a number', '{"from": "expo-image", "name": 123}'],
    ])('explains a typegen.types object entry whose name is %s', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"types": {"ImageRef": ${value}}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.ImageRef.name" in ${configPath}:`
      );
    });

    it('requires name when an imported type key is not a valid TypeScript identifier', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(
        configPath,
        JSON.stringify({ typegen: { types: { 'SharedRef<UIImage>': { from: 'expo-image' } } } })
      );

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.SharedRef<UIImage>" in ${configPath}: "name" is required`
      );
    });

    it('fails on invalid expo-module.config.json even when outputPath is explicit', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const outputPath = path.join(packageDir, 'src', 'custom.ts');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, '{ "typegen": ');

      await expect(generateTypes({ packageDir, outputPath, scannerPath })).rejects.toThrow(
        `Could not read the typegen config from ${configPath}:`
      );
      expect(fs.existsSync(path.join(tmpDir, 'args.json'))).toBe(false);
    });

    it.each([
      ['not a valid identifier', '{"from": "expo-image", "name": "Image", "as": "Bad-Name"}'],
      ['a reserved word', '{"from": "expo-image", "name": "Image", "as": "class"}'],
      [
        'a strict-mode restricted binding (eval)',
        '{"from": "expo-image", "name": "Image", "as": "eval"}',
      ],
      [
        'a strict-mode restricted binding (arguments)',
        '{"from": "expo-image", "name": "Image", "as": "arguments"}',
      ],
      [
        'a TypeScript type-grammar keyword (keyof)',
        '{"from": "expo-image", "name": "Image", "as": "keyof"}',
      ],
      [
        'a TypeScript predefined type keyword (string)',
        '{"from": "expo-image", "name": "Image", "as": "string"}',
      ],
      ['a number', '{"from": "expo-image", "name": "Image", "as": 42}'],
    ])('explains a typegen.types object entry whose as is %s', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"types": {"UIImage": ${value}}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.UIImage.as" in ${configPath}:`
      );
    });

    it('requires as when the imported name is a reserved word, strict-mode binding, or TS type keyword, and allows aliasing default', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(
        configPath,
        JSON.stringify({
          typegen: { types: { PlaybackStatus: { from: './types', name: 'default' } } },
        })
      );

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.PlaybackStatus" in ${configPath}: "as" is required because 'default' is a reserved word`
      );

      fs.writeFileSync(
        configPath,
        JSON.stringify({
          typegen: { types: { PlaybackStatus: { from: './types', name: 'eval' } } },
        })
      );

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.PlaybackStatus" in ${configPath}: "as" is required because 'eval'`
      );

      fs.writeFileSync(
        configPath,
        JSON.stringify({
          typegen: { types: { PlaybackStatus: { from: './types', name: 'readonly' } } },
        })
      );

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.PlaybackStatus" in ${configPath}: "as" is required because 'readonly'`
      );

      fs.writeFileSync(
        configPath,
        JSON.stringify({
          typegen: {
            types: {
              PlaybackStatus: { from: './types', name: 'default', as: 'Status' },
            },
          },
        })
      );
      const result = await generateTypes({ packageDir, scannerPath });
      expect(result.warnings).toEqual([]);
      expect(fs.readFileSync(path.join(packageDir, 'src', 'native.types.ts'), 'utf8')).toContain(
        "import type { default as Status } from './types';"
      );
    });

    it.each([
      ['malformed syntax', '"{ x: number; y: number"'],
      ['multiple statements', '"number; export type Extra = string"'],
      ['a line comment', '"string // oops"'],
      ['a block comment', '"/* doc */ string"'],
      ['leading/trailing whitespace', '" string "'],
    ])('explains an inline typegen.types string with %s before scanning', async (_, value) => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);
      fs.writeFileSync(configPath, `{"typegen": {"types": {"CGPoint": ${value}}}}`);

      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.CGPoint" in ${configPath}:`
      );
      expect(fs.existsSync(path.join(tmpDir, 'args.json'))).toBe(false);
    });

    it('rejects padded whitespace on keys and from specifiers, and handles __proto__ keys safely', async () => {
      const scannerPath = writeFakeScanner({ stdout: JSON.stringify(sampleScan) });
      const packageDir = path.join(tmpDir, 'pkg');
      const configPath = path.join(packageDir, 'expo-module.config.json');
      fs.mkdirSync(packageDir);

      fs.writeFileSync(
        configPath,
        JSON.stringify({ typegen: { types: { ' CGPoint': 'number' } } })
      );
      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types" key in ${configPath}:`
      );

      fs.writeFileSync(
        configPath,
        JSON.stringify({ typegen: { types: { ImageRef: { from: ' expo-image ' } } } })
      );
      await expect(generateTypes({ packageDir, scannerPath })).rejects.toThrow(
        `Invalid "typegen.types.ImageRef.from" in ${configPath}:`
      );

      const protoScan = {
        ...sampleScan,
        exports: {
          ...sampleScan.exports,
          modules: [
            {
              ...sampleScan.exports.modules[0],
              properties: [
                {
                  name: 'proto',
                  jsName: 'proto',
                  type: { kind: 'ref', name: '__proto__', typeof: 'object' },
                  readonly: true,
                  static: false,
                },
                {
                  name: 'str',
                  jsName: 'str',
                  type: { kind: 'ref', name: 'toString', typeof: 'object' },
                  readonly: true,
                  static: false,
                },
              ],
            },
          ],
        },
      };
      const protoScannerPath = writeFakeScanner({ stdout: JSON.stringify(protoScan) });
      fs.writeFileSync(configPath, '{"typegen": {"types": {"__proto__": "string"}}}');
      const result = await generateTypes({ packageDir, scannerPath: protoScannerPath });
      expect(result.outcome.kind).toBe('written');
      const output = fs.readFileSync(path.join(packageDir, 'src', 'native.types.ts'), 'utf8');
      expect(output).toContain('readonly proto: string;');
      expect(output).toContain('readonly str: unknown;');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: '/pkg/ios/Demo.swift',
          location: 'MyModule.str',
          message: "unresolved type 'toString' rendered as unknown",
        },
      ]);
    });
  });
});
