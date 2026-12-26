import fs from 'fs';
import path from 'path';

import { generateMocks } from '../typegen/generateMocks';
import { DEFAULT_OUTPUT_PATH as DEFAULT_TYPES_PATH } from '../typegen/generateTypes';
import { parseArgs } from './args';
import { styleFileName, styleTypeName, styleWarning } from './styles';
import {
  count,
  describeCounts,
  describeEmptyScan,
  describeWarnings,
  displayPath,
} from './typegenCommand';

const DEFAULT_OUTPUT_PATH = path.join('mocks', 'native.generated.ts');

const HELP = `Usage: expo-modules mockgen [options] [packageDir]

Generates the Jest mocks of the native API an Expo module exports to
JavaScript, which jest-expo loads in tests: a class for each @ExpoModule
module, @SharedObject, and @JSClass class, and the @JS functions and properties
of each public @ExpoView view. Each function returns a default value of its
result type.
Scans the package directory (default: the current directory) for Swift sources
and writes the mocks to a single TypeScript file, which imports its types from
the file that \`expo-modules typegen\` writes. When mocks/native.ts, the file
that jest-expo loads, is missing, also creates it. Change the mocks in that
file.

Options:
  -o, --out <path>  The TypeScript file to write, relative to the package
                    directory. Defaults to ${DEFAULT_OUTPUT_PATH}.
  --types <path>    The file that \`expo-modules typegen\` writes, relative to the
                    package directory. Defaults to "typegen.output" in
                    expo-module.config.json, or ${DEFAULT_TYPES_PATH}.
  --scanner <path>  Path to the Expo Modules scanner executable. Defaults to the
                    scanner of the expo-modules-macros version that
                    expo-modules-core depends on.
  --check           Verify that the files are up to date without writing them.
                    Exits with code 1 when they are not.
  -h, --help        Display this message.`;

export async function mockgenCommand(argv: string[]) {
  const args = parseArgs(
    {
      '--out': String,
      '--types': String,
      '--scanner': String,
      '--check': Boolean,
      '--help': Boolean,
      '-o': '--out',
      '-h': '--help',
    },
    argv,
    'expo-modules mockgen'
  );
  if (args['--help']) {
    console.log(HELP);
    return;
  }
  if (args._.length > 1) {
    throw new Error(
      `\`expo-modules mockgen\` takes at most one package directory, but got ${args._.length}: ` +
        `${args._.join(', ')}. Run \`expo-modules mockgen --help\` to see the usage.`
    );
  }

  const packageDir = path.resolve(args._[0] ?? '.');
  const outputPath = path.resolve(packageDir, args['--out'] ?? DEFAULT_OUTPUT_PATH);
  const typesPath = args['--types'] ? path.resolve(packageDir, args['--types']) : undefined;
  const scannerPath = args['--scanner'] ? path.resolve(args['--scanner']) : undefined;

  const result = await generateMocks({
    packageDir,
    outputPath,
    typesPath,
    scannerPath,
    check: args['--check'] ?? false,
  });

  const { outcome, entry } = result;
  const nothingFound =
    result.stats.filesScanned === 0
      ? describeEmptyScan(result.stats, packageDir)
      : `Scanned ${count(result.stats.filesScanned, 'Swift file')} in ${packageDir}, but none ` +
        'declares a module, shared object, class, or public view to mock.';
  const summary =
    `${describeCounts({ ...result.counts, records: 0, enums: 0, unions: 0 })} ` +
    `from ${count(result.stats.filesParsed, 'Swift file')}.`;
  switch (outcome.kind) {
    case 'written':
      console.log(`Generated ${styleFileName(displayPath(outcome.outputPath))}: ${summary}`);
      break;
    case 'unchanged':
      console.log(`${styleFileName(displayPath(outcome.outputPath))} is up to date: ${summary}`);
      break;
    case 'removed':
      console.log(
        `${nothingFound} Removed the previously generated ` +
          `${styleFileName(displayPath(outcome.outputPath))}.` +
          (fs.existsSync(entry.entryPath)
            ? ` If ${styleFileName(displayPath(entry.entryPath))} exports it, remove that export.`
            : '')
      );
      break;
    case 'empty':
      console.log(`${nothingFound} Nothing was written.`);
      break;
    case 'stale': {
      const file = styleFileName(displayPath(outcome.outputPath), process.stderr);
      console.error(
        outcome.expected === 'written'
          ? `${file} is out of date. Run \`expo-modules mockgen\` to update it.`
          : `${file} is no longer needed: the package exports nothing to mock. ` +
              `Run \`expo-modules mockgen\` to remove it.`
      );
      process.exitCode = 1;
      break;
    }
  }
  switch (entry.kind) {
    case 'created':
      console.log(
        `Created ${styleFileName(displayPath(entry.entryPath))}, which jest-expo loads. ` +
          'It exports the generated mocks. Change the mocks in this file.'
      );
      break;
    case 'missing':
      console.error(
        `${styleFileName(displayPath(entry.entryPath), process.stderr)} is missing, so jest-expo ` +
          "doesn't load the mocks. Run `expo-modules mockgen` to create it."
      );
      process.exitCode = 1;
      break;
  }

  const { warnings } = result;
  if (result.missingTypesFile) {
    console.warn(
      `\n${styleWarning('Warning:', process.stderr)} the mocks import their types from ` +
        `${styleFileName(displayPath(result.typesPath), process.stderr)}, which doesn't exist. ` +
        'Run `expo-modules typegen` to create it.'
    );
  }
  const heading = describeWarnings(warnings);
  if (heading) {
    console.warn(`\n${styleWarning(heading, process.stderr)}`);
    for (const warning of warnings) {
      console.warn(
        `${styleWarning('●', process.stderr)} ` +
          `${styleFileName(path.relative(packageDir, warning.file), process.stderr)}: ` +
          `${styleTypeName(warning.location, process.stderr)}: ${warning.message}.`
      );
    }
  }
}
