import { SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION } from 'expo-modules-macros';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { scanPackage } from '../scan';

// The scanned paths are not real packages, so scan with the macros this CLI is developed against.
jest.mock('../resolveMacros', () => ({
  ...jest.requireActual('../resolveMacros'),
  resolveMacros: () => jest.requireActual('expo-modules-macros'),
}));

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-modules-cli-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** An executable Node script that prints `stdout` and `stderr` and exits with `exitCode`. */
function writeFakeScanner(stdout: string, stderr: string, exitCode: number): string {
  const binaryPath = path.join(tmpDir, 'fake-scanner');
  fs.writeFileSync(
    binaryPath,
    `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(stdout)});\n` +
      `process.stderr.write(${JSON.stringify(stderr)});\nprocess.exitCode = ${exitCode};\n`,
    { mode: 0o755 }
  );
  return binaryPath;
}

const report = JSON.stringify({
  schemaVersion: SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION,
  exports: { modules: [], sharedObjects: [], records: [], enums: [], unions: [] },
  stats: { durationMs: 1, filesParsed: 0, filesScanned: 0 },
});

describe(scanPackage, () => {
  it('returns the parsed report', async () => {
    const binaryPath = writeFakeScanner(report, '', 0);
    const result = await scanPackage('/pkg', { binaryPath });
    expect(result.stats.filesScanned).toBe(0);
  });

  it('explains a missing scanner executable', async () => {
    await expect(scanPackage('/pkg', { binaryPath: path.join(tmpDir, 'nope') })).rejects.toThrow(
      /was not found at .*nope\. .*for macOS, Windows, and Linux with glibc .*including the optional ones\. On other platforms, .*--scanner/
    );
  });

  it('relays the scanner diagnostics when it exits non-zero', async () => {
    const binaryPath = writeFakeScanner('', "error: unknown subcommand 'scan-exports'\n", 2);
    await expect(scanPackage('/pkg', { binaryPath })).rejects.toThrow(
      "unknown subcommand 'scan-exports'"
    );
  });

  it('explains a scanner that cannot be executed', async () => {
    // A directory cannot be executed on any platform.
    await expect(scanPackage('/pkg', { binaryPath: tmpDir })).rejects.toThrow(
      /did not produce a report\. Make sure the file is executable and built for this platform/
    );
  });

  it('explains a schema version this CLI does not understand', async () => {
    const binaryPath = writeFakeScanner(
      report.replace(
        `"schemaVersion":${SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION}`,
        '"schemaVersion":99'
      ),
      '',
      0
    );
    await expect(scanPackage('/pkg', { binaryPath })).rejects.toThrow(
      `schema version 99, but this CLI understands version ${SUPPORTED_SCAN_EXPORTS_SCHEMA_VERSION}.`
    );
  });

  it('explains output that is not a report', async () => {
    const binaryPath = writeFakeScanner('not json', '', 0);
    await expect(scanPackage('/pkg', { binaryPath })).rejects.toThrow(/did not produce a report/);
  });
});
