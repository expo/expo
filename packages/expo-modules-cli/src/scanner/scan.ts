import type { ScanExportsResult } from 'expo-modules-macros';
import fs from 'fs';

import { resolveMacros } from './resolveMacros';

export type ScanOptions = {
  /** A scanner executable to use instead of the one shipped with the macros plugin. */
  binaryPath?: string;
};

/**
 * Scans a package's Swift sources for their JS-exported surface through the macros plugin's
 * `scanExports`, turning its failures into messages that say what to do next.
 */
export async function scanPackage(
  packageDir: string,
  { binaryPath }: ScanOptions = {}
): Promise<ScanExportsResult> {
  const { ScannerError, ScannerSchemaVersionError, getScannerBinaryPath, scanExports } =
    resolveMacros(packageDir);
  binaryPath ??= getScannerBinaryPath();
  if (!fs.existsSync(binaryPath)) {
    throw new Error(
      `The Expo Modules scanner executable was not found at ${binaryPath}. It ships with ` +
        `expo-modules-macros, a dependency of expo-modules-core, for macOS, Windows, and Linux with ` +
        `glibc (not Alpine Linux), on x64 and arm64. On these platforms, reinstall your JavaScript ` +
        `dependencies, including the optional ones. On other platforms, pass the path to a locally ` +
        `built scanner with --scanner.`
    );
  }
  try {
    return await scanExports([packageDir], { binaryPath });
  } catch (error) {
    if (error instanceof ScannerSchemaVersionError) {
      // The bundled scanner matches the wrapper it ships with, so a mismatch means a --scanner override.
      throw new Error(
        `The Expo Modules scanner at ${binaryPath} reports schema version ${error.found}, but this ` +
          `CLI understands version ${error.expected}. Pass a scanner built from the same release as ` +
          `this CLI with --scanner, or drop the option to use the one from expo-modules-macros.`
      );
    }
    if (error instanceof ScannerError && error.exitCode !== null) {
      // The scanner explains every failure on stderr, so its exit code adds nothing to the message.
      throw new Error(
        `The Expo Modules scanner failed to scan ${packageDir}. ` +
          `Fix the problem it reports below, then run the command again.\n${error.stderr.trim()}`
      );
    }
    if (error instanceof ScannerError) {
      // No exit code means the process never ran to completion: the binary could not be executed,
      // or it printed something other than a report.
      throw new Error(
        `The Expo Modules scanner at ${binaryPath} did not produce a report. Make sure the file is ` +
          `executable and built for this platform, or pass the path to another scanner with ` +
          `--scanner.\nDetails: ${error.message}`
      );
    }
    throw error;
  }
}
