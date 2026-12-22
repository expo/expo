import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { EventEmitter, EventSubscription } from 'fbemitter';
import * as React from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { BodyText } from '../../components/BodyText';
import Button from '../../components/Button';
import Colors from '../../constants/Colors';
import usePermissions from '../../utilities/usePermissions';

const STORAGE_KEY = 'expo-motion-activity-log';
const MOTION_ACTIVITY_TASK = 'motion-activity-updates';
const KEEP_ALIVE_TASK = 'motion-activity-keep-alive';
const MAX_LOG_ENTRIES = 50;

const activityEventsEmitter = new EventEmitter();

type LogEntry = {
  receivedAt: string;
  activities: Location.MotionActivityObject['activities'];
};

export default function BackgroundMotionActivityScreen() {
  const [permission] = usePermissions(Location.requestMotionActivityPermissionsAsync);

  if (!permission) {
    return (
      <BodyText style={styles.errorText}>
        {Platform.OS === 'android' ? 'Physical activity' : 'Motion & Fitness'} permission is
        required in order to use this feature. You can manually enable it at any time in the
        Settings app.
      </BodyText>
    );
  }

  return <BackgroundMotionActivityView />;
}

function BackgroundMotionActivityView() {
  const [isTracking, setIsTracking] = React.useState(false);
  const [isKeepAliveEnabled, setIsKeepAliveEnabled] = React.useState(false);
  const [log, setLog] = React.useState<LogEntry[]>([]);

  const onFocus = React.useCallback(() => {
    let isMounted = true;
    let subscription: EventSubscription | null = null;

    (async () => {
      const tracking = await Location.hasStartedMotionActivityUpdatesAsync(MOTION_ACTIVITY_TASK);
      const keepAlive = await Location.hasStartedLocationUpdatesAsync(KEEP_ALIVE_TASK);
      const savedLog = await getSavedLog();

      if (!isMounted) return;

      subscription = activityEventsEmitter.addListener('update', (nextLog: LogEntry[]) => {
        if (isMounted) setLog(nextLog);
      });

      setIsTracking(tracking);
      setIsKeepAliveEnabled(keepAlive);
      setLog(savedLog);
    })();

    return () => {
      isMounted = false;
      subscription?.remove();
    };
  }, []);

  useFocusEffect(onFocus);

  const toggleTracking = React.useCallback(async () => {
    if (isTracking) {
      await Location.stopMotionActivityUpdatesAsync(MOTION_ACTIVITY_TASK);
      setIsTracking(false);
      return;
    }

    await AsyncStorage.removeItem(STORAGE_KEY);
    setLog([]);
    await Location.startMotionActivityUpdatesAsync(MOTION_ACTIVITY_TASK, {
      foregroundService: {
        notificationTitle: 'expo-location-demo',
        notificationBody: 'Background motion activity is running...',
        notificationColor: Colors.tintColor,
      },
    });
    setIsTracking(true);
    alert(
      'Send the app to the background (or kill it on Android) and move around. Reopen the app ' +
        'to see whether updates were logged with a timestamp from while it was away.'
    );
  }, [isTracking]);

  const toggleKeepAlive = React.useCallback(async () => {
    if (isKeepAliveEnabled) {
      await Location.stopLocationUpdatesAsync(KEEP_ALIVE_TASK);
      setIsKeepAliveEnabled(false);
      return;
    }

    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return;
    await Location.requestBackgroundPermissionsAsync();
    await Location.startLocationUpdatesAsync(KEEP_ALIVE_TASK, {
      accuracy: Location.Accuracy.Lowest,
      distanceInterval: 3000,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
    });
    setIsKeepAliveEnabled(true);
  }, [isKeepAliveEnabled]);

  return (
    <View style={styles.screen}>
      <Button
        title={isTracking ? 'Stop tracking' : 'Start tracking'}
        style={styles.button}
        onPress={toggleTracking}
      />
      <Button
        title={
          isKeepAliveEnabled ? 'Disable keep-alive by location' : 'Enable keep-alive by location'
        }
        style={styles.button}
        onPress={toggleKeepAlive}
      />
      <ScrollView style={styles.log}>
        {log.length === 0 && (
          <BodyText style={styles.text}>No motion activity received yet.</BodyText>
        )}
        {log.map((entry, index) => (
          <BodyText key={index} style={styles.text}>
            {entry.receivedAt} — {describeActivities(entry.activities)}
          </BodyText>
        ))}
      </ScrollView>
    </View>
  );
}

function describeActivities(activities: LogEntry['activities']) {
  const detected = Object.entries(activities)
    .filter(([, state]) => state.detected)
    .map(([type, state]) => `${type} (${Location.MotionActivityConfidence[state.confidence]})`);

  return detected.length > 0 ? detected.join(', ') : 'none detected';
}

async function getSavedLog(): Promise<LogEntry[]> {
  try {
    const item = await AsyncStorage.getItem(STORAGE_KEY);
    return item ? JSON.parse(item) : [];
  } catch {
    return [];
  }
}

BackgroundMotionActivityScreen.navigationOptions = {
  title: 'Background motion activity',
};

// Android can start more than one job for this task around the same time. Chaining each
// append onto this queue keeps the read-modify-write cycle below from overlapping across
// concurrent task invocations, which would otherwise let one write clobber another.
let writeQueue: Promise<unknown> = Promise.resolve();

function appendToLog(entry: LogEntry) {
  writeQueue = writeQueue.then(async () => {
    const log = await getSavedLog();
    log.push(entry);

    const trimmedLog = log.slice(-MAX_LOG_ENTRIES);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trimmedLog));

    activityEventsEmitter.emit('update', trimmedLog);
  });
  return writeQueue;
}

TaskManager.defineTask(MOTION_ACTIVITY_TASK, async ({ data, error }: any) => {
  if (error) {
    console.log('Motion activity task error:', error);
    return;
  }

  await appendToLog({
    receivedAt: new Date().toISOString(),
    activities: data.activity.activities,
  });
});

// Location updates are only used to keep the iOS app running in the background.
TaskManager.defineTask(KEEP_ALIVE_TASK, async () => {});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: 10,
  },
  button: {
    marginBottom: 10,
  },
  log: {
    flex: 1,
  },
  text: {
    marginBottom: 4,
  },
  errorText: {
    fontSize: 15,
    margin: 20,
  },
});
