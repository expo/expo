import { Observe, type ObserveConfig } from 'expo-observe';
import { AppMetrics } from 'expo-observe/debug';
import { useGlobalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import e2eNames from '@/utils/e2eNames.json';
import { fixtureHost } from '@/utils/fixtureHost';
import { observeConfig } from '@/utils/observeConfig';

// Config changes that a test selects with the `config` link parameter. An unknown name, such as
// `default`, restores the base config.
const presets = {
  ignored: {
    ignoredEvents: ['debug.info_button_pressed'],
    ignoredMetrics: ['expo.navigation.tti'],
  },
  sampled: { sampleRate: 0, errorSampleRate: 1 },
  'dispatch-disabled': { dispatchingEnabled: false },
  'errors-disabled': { errorHandlingEnabled: false },
  'network-filter': { networkTraces: { filter: { hosts: [fixtureHost], methods: ['GET'] } } },
} satisfies Record<string, Partial<ObserveConfig>>;

export type E2EConfigName = keyof typeof presets | 'default';

// The links that the app has applied. The focused route gives its link parameters again when the
// user goes back to it, and that must not send a second marker.
const applied = new Set<string>();

// Calls `callback` when the app is active, because the foreground session exists only then.
// Returns a function that cancels the wait.
function onActive(callback: () => void) {
  if (AppState.currentState === 'active') {
    callback();
    return undefined;
  }
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      subscription.remove();
      callback();
    }
  });
  return () => subscription.remove();
}

// Lets an end-to-end test find its session. The test opens a screen with `runId` in the link, and
// this sends a marker event that carries it. A link without `runId` changes nothing. The status
// text tells the test when the marker is recorded, and when the dispatch is done.
export function E2ERun() {
  const {
    runId,
    phase = 'main',
    config,
  } = useGlobalSearchParams<{ runId?: string; phase?: string; config?: string }>();
  const [status, setStatus] = useState<string>();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const key = `${runId}:${phase}:${config}`;
    if (!runId || applied.has(key)) return;
    return onActive(async () => {
      applied.add(key);
      // The link can carry any name. An unknown name reads `undefined`.
      if (config)
        Observe.configure({ ...observeConfig, ...presets[config as keyof typeof presets] });
      const foreground = await AppMetrics.getForegroundSession();
      Observe.logEvent(e2eNames.marker, {
        attributes: { run_id: runId, phase, ...(foreground && { foreground_id: foreground.id }) },
      });
      setStatus(`${phase}: recorded`);
      // The dispatch fails when the device is offline.
      await Observe.dispatchEvents().catch(() => {});
      setStatus(`${phase}: settled`);
    });
  }, [runId, phase, config]);

  // The Android engine omits content under the status bar, so the text starts below it.
  return status ? (
    <Text testID="e2e-run-status" style={[styles.status, { top: insets.top }]}>
      {status}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  // Touches pass through the text, so it does not block a control that a test taps.
  status: {
    position: 'absolute',
    left: 0,
    fontSize: 8,
    pointerEvents: 'none',
  },
});
