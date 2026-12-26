import spawnAsync from '@expo/spawn-async';
import fs from 'fs';
import os from 'os';

import { buildHermesBundleAsync } from '../exportHermes';

jest.mock('@expo/spawn-async');
jest.mock('resolve-from', () => (_from: string, request: string) => `/hermes/${request}`);

type Compile = { finish: () => void; fail: (error: Error) => void };

const compiles: Compile[] = [];
const flushAsync = () => new Promise((resolve) => setTimeout(resolve, 50));

function build(name: string) {
  return buildHermesBundleAsync({
    projectRoot: '/app',
    filename: name,
    code: `/* ${name} */`,
    map: null,
    minify: true,
  });
}

beforeEach(() => {
  compiles.length = 0;
  jest.spyOn(fs, 'existsSync').mockReturnValue(true);
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(spawnAsync).mockImplementation(((_command: string, args: string[]) => {
    return new Promise<void>((resolve, reject) => {
      compiles.push({
        finish() {
          const outFile = args[args.indexOf('-out') + 1]!;
          fs.writeFileSync(outFile, fs.readFileSync(args[args.indexOf('-out') + 2]!));
          resolve();
        },
        fail: reject,
      });
    });
  }) as unknown as typeof spawnAsync);
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('compiles the bundles of two platforms at the same time', async () => {
  const builds = [build('ios'), build('android')];
  await flushAsync();
  expect(compiles).toHaveLength(Math.min(2, os.availableParallelism()));

  for (let i = 0; i < 2; i++) {
    compiles[i]!.finish();
    await flushAsync();
  }
  const outputs = await Promise.all(builds);
  expect(outputs.map(({ hbc }) => hbc.toString())).toEqual(['/* ios */', '/* android */']);
});

test('limits concurrent compiles, and a failed compile does not affect the others', async () => {
  const limit = Math.min(4, os.availableParallelism());
  const builds = Array.from({ length: limit + 3 }, (_, index) => build(`chunk-${index}`));
  const settled = Promise.allSettled(builds);

  await flushAsync();
  expect(compiles).toHaveLength(limit);

  compiles[0]!.fail(new Error('hermesc failed'));
  await flushAsync();
  expect(compiles).toHaveLength(limit + 1);

  for (let i = 1; i < builds.length; i++) {
    compiles[i]!.finish();
    await flushAsync();
  }
  const results = await settled;
  expect(results.map((result) => result.status)).toEqual([
    'rejected',
    ...Array(builds.length - 1).fill('fulfilled'),
  ]);
});
