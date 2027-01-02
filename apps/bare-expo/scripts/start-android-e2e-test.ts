#!/usr/bin/env bun

import spawnAsync from '@expo/spawn-async';
import assert from 'node:assert';
import * as path from 'path';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

import {
  annotate,
  createMaestroFlowAsync,
  fileExistsAsync,
  getCustomMaestroFlowsAsync,
  getStartMode,
  parseShard,
  retryAsync,
  prettyPrintTestSuiteLogs,
  printImageComparisonServerLogs,
  reportPendingSpecs,
  setupLogger,
  runCustomMaestroFlowsAsync,
  runMaestroAsync,
  selectShardFlows,
  TEST_DURATION_LABEL,
  startGroup,
  endGroup,
} from './lib/e2e-common';

const APP_ID = 'dev.expo.payments';
const OUTPUT_APP_PATH = 'android/app/build/outputs/apk/release/app-release.apk';
const NUM_OF_RETRIES = 6; // Number of retries for the suite

// Stands for the generated native modules test suite when the flows are split into shards.
const NATIVE_MODULES_FLOW = 'maestro-generated.yaml';

// Approximate CI durations of one passing run, in seconds (Blacksmith 4 vCPU, API 36, Dec 2026).
// Only used to balance `E2E_SHARD` shards; flows missing here count as 20s.
const FLOW_DURATIONS_SECONDS: Record<string, number> = {
  [NATIVE_MODULES_FLOW]: 94,
  'expo-ui/rnhostview-in-clickable.android.yaml': 53,
  'expo-video/playback-test.yaml': 41,
  'expo-video/player-output-test.yaml': 26,
  'expo-ui/host-in-pressable.android.yaml': 23,
  'expo-image/test.yaml': 15,
  'expo-video/fullscreen-test.yaml': 15,
  'expo-video/picture-in-picture-test.android.yaml': 14,
  'expo-ui/bottom-sheet-in-list.android.yaml': 13,
  'expo-video/surface-type-test.android.yaml': 10,
  'expo-ui/back-handler.android.yaml': 9,
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

(async () => {
  try {
    const startMode = getStartMode(__filename);

    const adbPath = await findAdbAsync();
    assert(adbPath, 'adb not found in PATH or ANDROID_HOME');

    const projectRoot = path.resolve(__dirname, '..');
    const appBinaryPath = path.join(projectRoot, OUTPUT_APP_PATH);

    if (startMode === 'BUILD' || startMode === 'BUILD_AND_TEST') {
      await buildAsync(projectRoot);
    }
    if (startMode === 'TEST' || startMode === 'BUILD_AND_TEST') {
      assert(
        await fileExistsAsync(appBinaryPath),
        `App binary not found at path: ${appBinaryPath}`
      );
      const deviceId = await queryDeviceIdAsync(adbPath);
      if (!deviceId) {
        throw new Error(
          `No connected Android device found. In CI, it should be started via the 'Use Android Emulator' action.`
        );
      }
      const e2eDir = path.join(projectRoot, 'e2e');

      // E2E_SHARD=<index>/<total> runs only this shard's part of the flows, so CI can split
      // them across jobs. Without it, every flow runs.
      const shard = parseShard(process.env.E2E_SHARD);
      let shardFlows: Set<string> | null = null;
      if (shard) {
        const allFlows = [
          ...(await getCustomMaestroFlowsAsync(e2eDir, 'android')),
          NATIVE_MODULES_FLOW,
        ];
        shardFlows = new Set(selectShardFlows(allFlows, shard, FLOW_DURATIONS_SECONDS));
        console.log(`Shard ${shard.index} of ${shard.total} runs:`, [...shardFlows]);
      }
      const isInShard = (flow: string) => !shardFlows || shardFlows.has(flow);

      // The app and the maestro driver survive across maestro invocations, so install
      // everything only once instead of paying for it on every flow and retry.
      await installAppAsync(adbPath, deviceId, appBinaryPath);

      await runCustomMaestroFlowsAsync(
        e2eDir,
        'android',
        async (flowRelativePaths, { attempt }) => {
          if (attempt > 1) {
            // Stop the app to reset any state left over by the failed flows; the next
            // openLink launches it again.
            await forceStopAppAsync(adbPath, deviceId);
          }
          return await testAsync(flowRelativePaths, deviceId, adbPath, e2eDir);
        },
        undefined,
        (flows) => flows.filter(isInShard)
      );

      if (!isInShard(NATIVE_MODULES_FLOW)) {
        return;
      }

      const maestroNativeModulesFlowFilePath = await createMaestroFlowAsync({
        appId: APP_ID,
        e2eDir,
      });
      const nativeModulesFlowRelativePath = path.relative(e2eDir, maestroNativeModulesFlowFilePath);

      await retryAsync(async (retryNumber) => {
        console.log(`Native modules test suite attempt ${retryNumber + 1} of ${NUM_OF_RETRIES}`);
        const failedFlows = await testAsync(
          [nativeModulesFlowRelativePath],
          deviceId,
          adbPath,
          e2eDir
        );
        if (failedFlows.length > 0) {
          annotate(
            retryNumber + 1 >= NUM_OF_RETRIES ? 'error' : 'warning',
            'Native modules test suite failed',
            `attempt ${retryNumber + 1} of ${NUM_OF_RETRIES} failed`
          );
          throw new Error('Native modules test suite failed.');
        }
      }, NUM_OF_RETRIES);
    }
  } catch (e) {
    console.error('Uncaught Error', e);
    process.exit(1);
  }
})();

async function buildAsync(projectRoot: string): Promise<void> {
  console.log('\n💿 Building App');
  await spawnAsync(
    './gradlew',
    ['--build-cache', '--no-configuration-cache', ':app:assembleRelease', '-x', 'lintVitalRelease'],
    {
      stdio: 'inherit',
      cwd: path.join(projectRoot, 'android'),
    }
  );
}

async function installAppAsync(
  adbPath: string,
  deviceId: string,
  appBinaryPath: string
): Promise<void> {
  console.log(`\n🔌 Installing App - appBinaryPath[${appBinaryPath}]`);
  await spawnAsync(adbPath, ['-s', deviceId, 'install', '-r', appBinaryPath]);
}

async function forceStopAppAsync(adbPath: string, deviceId: string): Promise<void> {
  await spawnAsync(adbPath, ['-s', deviceId, 'shell', 'am', 'force-stop', APP_ID]);
}

// The maestro driver only needs to be installed by the first invocation; later invocations
// reuse it, which saves about a minute each.
let reinstallMaestroDriver = true;

async function testAsync(
  flowRelativePaths: string[],
  deviceId: string,
  adbPath: string,
  e2eDir: string
): Promise<string[]> {
  startGroup(flowRelativePaths.join(', '));
  const stopLogCollectionController = new AbortController();

  console.log(
    `\n📷 Starting Maestro tests - deviceId[${deviceId}] flows[${flowRelativePaths.join(', ')}]`
  );
  const getLogs = setupLogger(`adb logcat -e ${APP_ID}`, stopLogCollectionController.signal);
  // The JavaScript console of the app. The filter above does not match these lines.
  const getJavaScriptLogs = setupLogger(
    'adb logcat -T 1 -s ReactNativeJS',
    stopLogCollectionController.signal
  );
  try {
    console.time(TEST_DURATION_LABEL);
    let failedFlows: string[];
    try {
      failedFlows = await runMaestroAsync({
        deviceArgs: ['--platform', 'android'],
        flowRelativePaths,
        e2eDir,
        reinstallDriver: reinstallMaestroDriver,
      });
    } finally {
      console.timeEnd(TEST_DURATION_LABEL);
    }
    // Not reached when maestro fails without results, so a driver that failed to start gets
    // reinstalled by the retry.
    reinstallMaestroDriver = false;

    stopLogCollectionController.abort();
    const javaScriptLogs = await getJavaScriptLogs();
    reportPendingSpecs(javaScriptLogs);

    if (failedFlows.length > 0) {
      console.warn(`\n⚠️ Maestro flows failed: ${failedFlows.join(', ')}\n\n`);
      const logs = await getLogs();
      console.log(prettyPrintTestSuiteLogs(javaScriptLogs));
      await printImageComparisonServerLogs();
      if (!(await isAppRunning())) {
        if (logs.length > 0) {
          console.warn(
            '\n\n  ❌ The runner app has probably crashed, here are the recent native error logs:\n\n'
          );
          console.log(logs.slice(-30).join('\n'));
        } else {
          console.warn(
            '\n\n  ❌ The runner app has probably crashed, but no native logs were captured.\n\n'
          );
        }
      }
      console.log('\n\n');
    }
    return failedFlows;
  } finally {
    endGroup();
    stopLogCollectionController.abort();
  }
}

async function isAppRunning() {
  const adbPath = await findAdbAsync();
  try {
    await spawnAsync(adbPath, ['shell', 'pidof', APP_ID]);
    return true;
  } catch {
    return false;
  }
}

async function findAdbAsync(): Promise<string | null> {
  let adbPath: string | null = null;
  try {
    const { stdout } = await spawnAsync('which', ['adb']);
    adbPath = stdout.trim();
  } catch {}

  const androidHomeAdbPath = path.join(process.env.ANDROID_HOME || '', 'platform-tools', 'adb');
  if (await fileExistsAsync(androidHomeAdbPath)) {
    adbPath = androidHomeAdbPath;
  }

  return adbPath;
}

async function queryDeviceIdAsync(adbPath: string): Promise<string | null> {
  const { stdout } = await spawnAsync(adbPath, ['devices']);
  const lines = stdout.split('\n');
  for (const line of lines) {
    if (line.startsWith('List of devices')) {
      continue;
    }
    if (line.includes('device')) {
      return line.split('\t')[0];
    }
  }
  return null;
}
