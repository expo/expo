/* eslint-env node */
const path = require('node:path');

// `@jest/test-sequencer` is not a direct dependency, so resolve it through Jest itself.
function resolveFrom(id, fromFile) {
  return require.resolve(id, { paths: [path.dirname(fromFile)] });
}
const jestCore = resolveFrom('@jest/core/package.json', require.resolve('jest/package.json'));
const jestConfig = resolveFrom('jest-config/package.json', jestCore);
const Sequencer = require(resolveFrom('@jest/test-sequencer', jestConfig)).default;

/**
 * Approximate seconds each test file takes on the `jest-ubuntu` CI job, keyed by its path
 * relative to `e2e/`. Taken from the CI logs; refresh it when shards drift apart.
 */
const durations = require('./test-durations.json');

/** Estimate for test files missing from `test-durations.json`. */
const UNKNOWN_TEST_DURATION = 10;

/**
 * Jest's default `--shard` splits test files by path hash, which left one shard with several
 * of the slowest export tests. This sequencer splits them by their known duration instead:
 * longest first, each to the shard with the least work so far. It only uses the checked-in
 * durations and file paths, so every shard computes the same split.
 */
class DurationSequencer extends Sequencer {
  shard(tests, { shardIndex, shardCount }) {
    const weighted = tests
      .map((test) => {
        const relativePath = path
          .relative(test.context.config.rootDir, test.path)
          .split(path.sep)
          .join('/');
        return {
          test,
          relativePath,
          duration: durations[relativePath] ?? UNKNOWN_TEST_DURATION,
        };
      })
      .sort(
        (a, b) =>
          b.duration - a.duration ||
          (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0)
      );

    const loads = new Array(shardCount).fill(0);
    const selected = [];
    for (const { test, duration } of weighted) {
      const target = loads.indexOf(Math.min(...loads));
      loads[target] += duration;
      if (target === shardIndex - 1) {
        selected.push(test);
      }
    }
    return selected;
  }
}

module.exports = DurationSequencer;
