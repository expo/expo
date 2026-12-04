import { NavigationIndependentTree } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import { Observe, ObserveErrorBoundary, ObserveInteractiveMarker } from 'expo-observe';
import { AppMetrics } from 'expo-observe/debug';
import { ObserveNavigationContainer } from 'expo-observe/integrations/react-navigation';
import { useRouter } from 'expo-router';
import { checkForUpdateAsync, fetchUpdateAsync, reloadAsync, updateId } from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { JS_THREAD_TRIGGERS } from '@/components/hangTriggers.shared';
import CrashTester from '@/modules/crash-tester';
import { e2eNavigation, observeConfig } from '@/utils/observeConfig';
import type { Scenario } from '@/utils/test-cases';
import { useTheme } from '@/utils/theme';

type ScenarioProps = {
  runId: string;
  scenario: Scenario;
  phase?: string;
  networkUrl?: string;
  imageUrl?: string;
  instructions?: string;
};

const NativeStack = createNativeStackNavigator();
const burstSize = 120;
const { logger } = require('react-native-reanimated/src/common/logger') as {
  logger: { warn(message: string): void; error(message: string): void };
};

function NativeDestination() {
  return (
    <>
      <ObserveInteractiveMarker />
      <Text testID="observe-e2e-native-destination">Destination</Text>
    </>
  );
}

function NativeNavigation({ runId }: { runId: string }) {
  return (
    <NavigationIndependentTree>
      <ObserveNavigationContainer>
        <NativeStack.Navigator>
          <NativeStack.Screen name="ObserveE2EStart">
            {({ navigation }) => (
              <Button
                title="Open native stack screen"
                testID="observe-e2e-native-navigate"
                onPress={() =>
                  navigation.navigate('ObserveE2EDestination', {
                    accountId: 'filtered-account',
                    tab: runId,
                  })
                }
              />
            )}
          </NativeStack.Screen>
          <NativeStack.Screen name="ObserveE2EDestination" component={NativeDestination} />
        </NativeStack.Navigator>
      </ObserveNavigationContainer>
    </NavigationIndependentTree>
  );
}

function ThrowDuringRender({ message }: { message: string }): never {
  throw new Error(message);
}

export function ObserveScenario({
  runId,
  scenario,
  phase = 'main',
  networkUrl,
  imageUrl,
  instructions,
}: ScenarioProps) {
  const router = useRouter();
  const theme = useTheme();
  const [fixtureUrl, setFixtureUrl] = useState('');
  const [loadedImageUrl, setLoadedImageUrl] = useState(imageUrl);
  const changedConfig = useRef(false);
  const [status, setStatus] = useState('');
  const [renderError, setRenderError] = useState(false);
  const marker = {
    attributes: { run_id: runId, phase, scenario },
  };

  useEffect(() => {
    return () => {
      if (instructions && changedConfig.current) Observe.configure(observeConfig);
    };
  }, [instructions]);

  function configure(config: Parameters<typeof Observe.configure>[0]) {
    changedConfig.current = true;
    Observe.configure(config);
  }

  async function mark() {
    const foreground = scenario === 'background' ? await AppMetrics.getForegroundSession() : null;
    Observe.logEvent('observe-e2e.marker', {
      attributes: { ...marker.attributes, ...(foreground && { foreground_id: foreground.id }) },
    });
  }

  async function run() {
    setStatus('Running');
    try {
      switch (scenario) {
        case 'startup':
          Observe.markInteractive();
          break;
        case 'dispatch':
          Observe.setGlobalAttributes({ suite_attribute: 'global' });
          Observe.logEvent('observe-e2e.typed', {
            severity: 'warn',
            attributes: { ...marker.attributes, amount: 42, enabled: true },
          });
          await Observe.dispatchEvents();
          Observe.setGlobalAttributes(null);
          Observe.logEvent('observe-e2e.cleared', marker);
          break;
        case 'burst':
          for (let index = 0; index < burstSize; index++) {
            Observe.logEvent('observe-e2e.burst', { attributes: { run_id: runId, index } });
          }
          break;
        case 'ignored':
          configure({
            ...observeConfig,
            ignoredEvents: ['observe-e2e.excluded'],
            ignoredMetrics: ['expo.navigation.tti'],
          });
          Observe.logEvent('observe-e2e.excluded', marker);
          break;
        case 'sampled':
          configure({ ...observeConfig, sampleRate: 0, errorSampleRate: 1 });
          Observe.logEvent('observe-e2e.excluded', marker);
          Observe.reportError(new Error(`Sampled error ${runId}`));
          Observe.reportFeedback({
            id: 'observe-e2e',
            message: `Synthetic feedback ${runId}`,
            rating: 4,
            scale: { min: 1, max: 5 },
            attributes: marker.attributes,
          });
          await Observe.dispatchEvents();
          Observe.configure(observeConfig);
          break;
        case 'errors':
          Observe.reportError(new Error(`Caught error ${runId}`));
          Observe.reportError(`Non-Error throw ${runId}`);
          ErrorUtils.getGlobalHandler()(new Error(`Global handler error ${runId}`), false);
          setRenderError(true);
          break;
        case 'dispatch-disabled':
          configure({ ...observeConfig, dispatchingEnabled: false });
          Observe.logEvent('observe-e2e.paused', marker);
          await Observe.dispatchEvents();
          setStatus('Ready');
          return;
        case 'errors-disabled':
          ErrorUtils.getGlobalHandler()(new Error(`Enabled control error ${runId}`), false);
          break;
        case 'integrations':
          logger.warn(`Observe warning ${runId}`);
          logger.error(`Observe Reanimated error ${runId}`);
          JS_THREAD_TRIGGERS[1].run();
          break;
        case 'traces': {
          const startTime = Date.now();
          await Observe.withSpan(
            'observe-e2e.parent',
            async (parent) => {
              parent.addEvent('checkpoint', { attributes: marker.attributes });
              const child = Observe.startSpan('observe-e2e.child', { parent });
              child.end({ status: 'ok' });
              await Observe.withSpan(
                'observe-e2e.error',
                () => {
                  throw new Error(`Span error ${runId}`);
                },
                { parent }
              ).catch(() => {});
            },
            { attributes: marker.attributes }
          );
          Observe.recordSpan('observe-e2e.recorded', {
            startTime,
            endTime: Math.max(Date.now(), startTime + 1),
            attributes: marker.attributes,
          });
          break;
        }
        case 'network': {
          const url = networkUrl ?? fixtureUrl.trim();
          if (!url) throw new Error('Add an HTTPS test server URL.');
          const origin = new URL(url).origin;
          configure({
            ...observeConfig,
            networkTraces: { filter: { hosts: [new URL(origin).hostname], methods: ['GET'] } },
          });
          const head = await fetch(`${origin}/status/200`, { method: 'HEAD' });
          if (head.status !== 200) throw new Error(`HTTP fixture returned ${head.status} for HEAD`);
          for (const [path, statusCode] of [
            ['/status/200', 200],
            ['/status/404', 404],
          ] as const) {
            const response = await fetch(`${origin}${path}?sig=${runId}`);
            if (response.status !== statusCode)
              throw new Error(`HTTP fixture returned ${response.status}`);
          }
          Observe.configure(observeConfig);
          break;
        }
        case 'ota': {
          if (phase !== 'updated') {
            const update = await checkForUpdateAsync();
            if (!update.isAvailable) throw new Error('No update is available on the test channel');
            await fetchUpdateAsync();
          }
          break;
        }
      }
      await mark();
      if (scenario !== 'background') await Observe.dispatchEvents();
      setStatus('Ready');
    } catch (error) {
      Observe.configure(observeConfig);
      setStatus(String(error));
    }
  }

  async function triggerFatal() {
    await mark();
    await Observe.dispatchEvents();
    if (scenario === 'fatal-js') {
      setTimeout(() => {
        throw new Error(`Fatal JS error ${runId}`);
      }, 0);
    } else {
      CrashTester?.triggerCrash('fatalError');
    }
  }

  const caseDetails = instructions && (
    <>
      <Text style={[styles.instructions, { color: theme.text.default }]}>{instructions}</Text>
      <Text selectable style={[styles.instructions, { color: theme.text.secondary }]}>
        Run ID {runId}
      </Text>
    </>
  );

  if (scenario === 'react-navigation' && e2eNavigation === 'react-navigation') {
    return (
      <View
        style={{
          flex: 1,
          paddingTop: instructions ? 0 : 64,
          backgroundColor: theme.background.screen,
        }}>
        {caseDetails && <View style={{ padding: 24 }}>{caseDetails}</View>}
        <NativeNavigation runId={runId} />
        <Button
          title="Send marker"
          testID="observe-e2e-native-flush"
          onPress={async () => {
            await mark();
            await Observe.dispatchEvents();
          }}
        />
      </View>
    );
  }

  if (scenario === 'root-error' && renderError) {
    return <ThrowDuringRender message={`Root render error ${runId}`} />;
  }

  return (
    <ScrollView
      style={{ backgroundColor: theme.background.screen }}
      contentContainerStyle={{ padding: 24, paddingTop: instructions ? 24 : 64 }}
      keyboardShouldPersistTaps="handled">
      {scenario !== 'startup' && <ObserveInteractiveMarker />}
      {caseDetails}
      {instructions && (scenario === 'network' || scenario === 'image') && (
        <TextInput
          accessibilityLabel={scenario === 'image' ? 'HTTPS image URL' : 'HTTPS test server URL'}
          placeholder={scenario === 'image' ? 'HTTPS image URL' : 'HTTPS test server URL'}
          placeholderTextColor={theme.text.secondary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          value={fixtureUrl}
          onChangeText={setFixtureUrl}
          style={[styles.input, { color: theme.text.default, borderColor: theme.text.secondary }]}
        />
      )}
      {instructions && scenario === 'image' && (
        <Button
          title="Load image"
          disabled={!fixtureUrl.trim()}
          onPress={() => {
            setStatus('Loading image');
            setLoadedImageUrl(fixtureUrl.trim());
          }}
        />
      )}
      <Button
        title="Run scenario"
        testID="observe-e2e-run"
        disabled={!!instructions && scenario === 'image' && status !== 'Image loaded'}
        onPress={run}
      />
      <Text testID="observe-e2e-status" style={{ color: theme.text.default }}>
        {status}
      </Text>
      {scenario === 'errors' && (
        <ObserveErrorBoundary fallback={<Text>Boundary caught the error</Text>}>
          {renderError && <ThrowDuringRender message={`Render error ${runId}`} />}
        </ObserveErrorBoundary>
      )}
      {scenario === 'root-error' && (
        <Button
          title="Throw at root"
          testID="observe-e2e-root-error"
          onPress={() => setRenderError(true)}
        />
      )}
      {scenario === 'errors-disabled' && (
        <Button
          title="Disable automatic error reporting"
          testID="observe-e2e-suppress-errors"
          onPress={async () => {
            configure({ ...observeConfig, errorHandlingEnabled: false });
            ErrorUtils.getGlobalHandler()(new Error(`Disabled error ${runId}`), false);
            Observe.logEvent('observe-e2e.marker', {
              attributes: { ...marker.attributes, phase: 'suppressed' },
            });
            await Observe.dispatchEvents();
            setStatus('Suppression checked');
          }}
        />
      )}
      {scenario === 'dispatch-disabled' && (
        <Button
          title="Resume dispatch"
          testID="observe-e2e-resume"
          onPress={async () => {
            Observe.configure(observeConfig);
            Observe.logEvent('observe-e2e.resumed', marker);
            await mark();
            await Observe.dispatchEvents();
          }}
        />
      )}
      {scenario === 'image' && loadedImageUrl && (
        <Image
          style={{ width: 40, height: 40 }}
          source={`${loadedImageUrl}${loadedImageUrl.includes('?') ? '&' : '?'}token=${runId}`}
          allowDownscaling={false}
          accessibilityLabel="Large test image"
          onLoad={() => setStatus('Image loaded')}
          onError={(error) => setStatus(error.error)}
        />
      )}
      {(scenario === 'router' || scenario === 'ignored') && (
        <Button
          title="Open Router screen"
          testID="observe-e2e-router-navigate"
          onPress={() =>
            router.push({
              pathname: '/examples/nested-stack/[userId]/[accountId]',
              params: {
                userId: 'fixture-user',
                accountId: 'filtered-account',
                firstName: 'filtered-name',
                tab: runId,
              },
            })
          }
        />
      )}
      {scenario === 'router' && (
        <>
          <Button
            title="Open modal"
            testID="observe-e2e-router-modal"
            onPress={() => router.push('/examples/nested-stack/nested/modal')}
          />
          <Button
            title="Open redirect"
            testID="observe-e2e-router-redirect"
            onPress={() => router.push('/redirect')}
          />
        </>
      )}
      {(scenario === 'native-crash' || scenario === 'fatal-js') && (
        <Button title="Trigger fatal error" testID="observe-e2e-fatal" onPress={triggerFatal} />
      )}
      {scenario === 'ota' && (
        <>
          <Text testID="observe-e2e-update-id">{updateId ?? 'embedded'}</Text>
          <Button
            title="Reload update"
            testID="observe-e2e-reload"
            onPress={() => void reloadAsync()}
          />
        </>
      )}
      <Button
        title="Dispatch events"
        testID="observe-e2e-flush"
        onPress={() => void Observe.dispatchEvents()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  instructions: { fontSize: 16, marginBottom: 16 },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 16 },
});
