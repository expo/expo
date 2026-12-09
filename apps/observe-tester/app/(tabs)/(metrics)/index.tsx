import { Observe, useObserve } from 'expo-observe';
import { AppMetrics } from 'expo-observe/debug';
import { checkForUpdateAsync, fetchUpdateAsync, reloadAsync, useUpdates } from 'expo-updates';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/Button';
import { Divider } from '@/components/Divider';
import { useTheme } from '@/utils/theme';

export default function Index() {
  const theme = useTheme();
  const { isUpdateAvailable, isUpdatePending, availableUpdate, currentlyRunning } = useUpdates();

  const { markInteractive } = useObserve();
  const [markedInteractive, setMarkedInteractive] = useState(false);

  async function handleMarkInteractive() {
    // Fire a network request first so it lands inside the launch→TTI window and shows up in the
    // TTI metric's expo.network.requests.* params. Failures are swallowed — this is exercise code.
    try {
      await fetch('https://expo.dev');
    } catch {
      // ignore
    }
    await markInteractive();
    setMarkedInteractive(true);
  }

  async function handleDispatchEvents() {
    await Observe.dispatchEvents();
  }

  async function handleClearStoredEntries() {
    await AppMetrics.clearStoredEntries();
  }

  async function handleCheckForUpdate() {
    await checkForUpdateAsync();
  }

  async function downloadUpdate() {
    await fetchUpdateAsync();
  }

  async function reload() {
    setTimeout(() => reloadAsync(), 2000);
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background.screen }]}
      contentContainerStyle={styles.contentContainer}>
      <Button
        title="Mark as interactive"
        testID="metrics-mark-interactive"
        onPress={handleMarkInteractive}
        theme="secondary"
      />
      {markedInteractive ? (
        <Text testID="metrics-marked-interactive" style={{ color: theme.text.default }}>
          Marked as interactive
        </Text>
      ) : null}
      <Button
        title="Dispatch events"
        testID="metrics-dispatch"
        onPress={handleDispatchEvents}
        theme="secondary"
      />
      <Button title="Clear stored entries" onPress={handleClearStoredEntries} theme="secondary" />
      <Button
        title="Check for update"
        testID="updates-check"
        onPress={() => handleCheckForUpdate()}
        theme="secondary"
      />
      {isUpdateAvailable && !isUpdatePending ? (
        <Button
          title={`Download update ${availableUpdate?.updateId}`}
          testID="updates-download"
          onPress={() => downloadUpdate()}
          theme="secondary"
        />
      ) : null}
      {isUpdatePending ? (
        <Button
          title={`Launch update ${availableUpdate?.updateId}`}
          testID="updates-launch"
          onPress={() => reload()}
          theme="secondary"
        />
      ) : null}
      <Text testID="updates-current" style={{ color: theme.text.default }}>
        {`Currently running ${currentlyRunning.updateId}`}
      </Text>
      <Text style={{ color: theme.text.default }}>
        {`${currentlyRunning.isEmbeddedLaunch ? 'Embedded bundle' : 'OTA bundle'}`}
      </Text>

      <Divider />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
  },
  contentContainer: {
    paddingBottom: Platform.select({ ios: 30, android: 150 }),
  },
});
