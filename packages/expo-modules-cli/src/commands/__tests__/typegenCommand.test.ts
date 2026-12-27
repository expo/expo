import { SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION } from 'expo-modules-macros';
import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  describeCounts,
  describeEmptyScan,
  describeWarnings,
  typegenCommand,
} from '../typegenCommand';

// The scanned paths are not real packages, so scan with the macros this CLI is developed against.
jest.mock('../../scanner/resolveMacros', () => ({
  ...jest.requireActual('../../scanner/resolveMacros'),
  resolveMacros: () => jest.requireActual('expo-modules-macros'),
}));

const FILE = '/pkg/ios/Demo.swift';

describe(describeWarnings, () => {
  it('returns nothing without warnings', () => {
    expect(describeWarnings([])).toBeNull();
  });

  it('counts the warnings and how many rendered a type as unknown', () => {
    expect(
      describeWarnings([
        {
          kind: 'unknown',
          file: FILE,
          location: 'M.a',
          message: "unresolved type 'X' rendered as unknown",
        },
        {
          kind: 'unknown',
          file: FILE,
          location: 'M.b',
          message: "unmodeled Swift type '(Int, Int)' rendered as unknown",
        },
        {
          kind: 'skipped',
          file: FILE,
          location: 'M.c',
          message: "another member already uses the JS name 'c', so this one was skipped",
        },
      ])
    ).toBe('3 warnings, 2 rendered as unknown, 1 skipped:');
  });

  it('uses singular forms', () => {
    expect(
      describeWarnings([
        {
          kind: 'unknown',
          file: FILE,
          location: 'M.a',
          message: "unresolved type 'X' rendered as unknown",
        },
      ])
    ).toBe('1 warning, 1 rendered as unknown:');
  });

  it('leaves out categories that do not apply', () => {
    expect(
      describeWarnings([
        {
          kind: 'inlined',
          file: FILE,
          location: 'M',
          message:
            "another declaration already uses the TypeScript name 'MEvents', so the events map was inlined",
        },
      ])
    ).toBe('1 warning:');
  });

  it('counts the dropped doc comments', () => {
    expect(
      describeWarnings([
        {
          kind: 'dropped',
          file: '/pkg/src/package.generated.ts',
          location: 'M.a',
          message:
            'no longer generated, so its doc comment was dropped. If it was renamed, add the ' +
            'comment below to the new name',
        },
        {
          kind: 'changed',
          file: '/pkg/src/package.generated.ts',
          location: 'M.b',
          message: 'the declaration changed, so check that its doc comment is still accurate',
        },
      ])
    ).toBe('2 warnings, 1 doc comment dropped:');
  });
});

describe(describeEmptyScan, () => {
  const packageDir = '/pkg';

  it('explains that no Swift file was found', () => {
    expect(describeEmptyScan({ filesScanned: 0, filesParsed: 0, durationMs: 1 }, packageDir)).toBe(
      'No Swift files found in /pkg. The scan skips dependency, build, test, and example ' +
        'directories, so the Swift sources of the package must live outside those.'
    );
  });

  it('explains that no scanned file declares an exported type', () => {
    expect(describeEmptyScan({ filesScanned: 3, filesParsed: 0, durationMs: 1 }, packageDir)).toBe(
      'Scanned 3 Swift files in /pkg, but none declares a native type exported to JavaScript.'
    );
  });

  it('uses the singular form for one file', () => {
    expect(
      describeEmptyScan({ filesScanned: 1, filesParsed: 0, durationMs: 1 }, packageDir)
    ).toMatch(/^Scanned 1 Swift file in/);
  });
});

describe(describeCounts, () => {
  it('lists only the kinds with declarations, in a fixed order', () => {
    expect(
      describeCounts({
        modules: 1,
        sharedObjects: 0,
        classes: 0,
        records: 1,
        enums: 4,
        unions: 0,
        views: 0,
      })
    ).toBe('1 module, 1 record, 4 enums');
  });

  it('pluralizes each kind by its own count', () => {
    expect(
      describeCounts({
        modules: 2,
        sharedObjects: 1,
        classes: 2,
        records: 0,
        enums: 0,
        unions: 3,
        views: 2,
      })
    ).toBe('2 modules, 1 shared object, 2 classes, 3 unions, 2 views');
  });
});

describe(typegenCommand, () => {
  const sampleScan = {
    schemaVersion: SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION,
    exports: {
      records: [],
      sharedObjects: [],
      classes: [],
      modules: [
        {
          name: 'MyModule',
          jsName: 'MyModule',
          file: '/pkg/ios/Demo.swift',
          accessLevel: 'public',
          events: [],
          functions: [],
          properties: [],
          classes: [],
        },
      ],
      enums: [],
      unions: [],
      views: [],
    },
    stats: { durationMs: 1, filesParsed: 1, filesScanned: 1 },
  };

  let tmpDir: string;
  let logSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-modules-cli-'));
    process.exitCode = undefined;
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.exitCode = undefined;
    logSpy.mockRestore();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  function writeFakeScanner(): string {
    const scannerPath = path.join(tmpDir, 'fake-scanner');
    fs.writeFileSync(
      scannerPath,
      `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(JSON.stringify(sampleScan))});\n`,
      { mode: 0o755 }
    );
    return scannerPath;
  }

  it('writes to src/package.generated.ts by default', async () => {
    const scanner = writeFakeScanner();
    const packageDir = path.join(tmpDir, 'pkg');
    fs.mkdirSync(packageDir);

    await typegenCommand(['--scanner', scanner, packageDir]);

    expect(fs.existsSync(path.join(packageDir, 'src', 'package.generated.ts'))).toBe(true);
    expect(fs.existsSync(path.join(packageDir, 'src', 'native.types.ts'))).toBe(false);
  });

  it('reads typegen.output from expo-module.config.json', async () => {
    const scanner = writeFakeScanner();
    const packageDir = path.join(tmpDir, 'pkg');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(
      path.join(packageDir, 'expo-module.config.json'),
      JSON.stringify({ typegen: { output: 'src/app-metrics/package.generated.ts' } })
    );

    await typegenCommand(['--scanner', scanner, packageDir]);

    expect(fs.existsSync(path.join(packageDir, 'src', 'app-metrics', 'package.generated.ts'))).toBe(
      true
    );
    expect(fs.existsSync(path.join(packageDir, 'src', 'package.generated.ts'))).toBe(false);
  });

  it('overrides typegen.output in expo-module.config.json with --out', async () => {
    const scanner = writeFakeScanner();
    const packageDir = path.join(tmpDir, 'pkg');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(
      path.join(packageDir, 'expo-module.config.json'),
      JSON.stringify({ typegen: { output: 'src/from-config.ts' } })
    );

    await typegenCommand(['--scanner', scanner, '--out', 'src/from-cli.ts', packageDir]);

    expect(fs.existsSync(path.join(packageDir, 'src', 'from-cli.ts'))).toBe(true);
    expect(fs.existsSync(path.join(packageDir, 'src', 'from-config.ts'))).toBe(false);
  });

  it('uses typegen.output in expo-module.config.json with --check', async () => {
    const scanner = writeFakeScanner();
    const packageDir = path.join(tmpDir, 'pkg');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(
      path.join(packageDir, 'expo-module.config.json'),
      JSON.stringify({ typegen: { output: 'src/custom.ts' } })
    );

    await typegenCommand(['--scanner', scanner, '--check', packageDir]);

    expect(process.exitCode).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('custom.ts'));

    process.exitCode = undefined;
    await typegenCommand(['--scanner', scanner, packageDir]);
    await typegenCommand(['--scanner', scanner, '--check', packageDir]);

    expect(process.exitCode).toBeUndefined();
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['padded with whitespace', ' src/out.ts'],
    ['the package directory', '.'],
  ])('rejects an --out value that is %s', async (_, value) => {
    const scanner = writeFakeScanner();
    const packageDir = path.join(tmpDir, 'pkg');
    fs.mkdirSync(packageDir);

    await expect(
      typegenCommand(['--scanner', scanner, '--out', value, packageDir])
    ).rejects.toThrow(/Invalid `--out` value/);
  });
});
