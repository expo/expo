import {
  GeofencingHandle,
  Location,
  LocationButton,
  LocationButtonAndroidText,
  LocationButtonIOSText,
  LocationProfile,
  LocationProvider,
  LocationUpdatesHandle,
  PositionWatchHandle,
  HeadingWatchHandle,
  type BackgroundTaskStatus,
  type HeadingWatchStatus,
  type GeofencingRegion,
  type Position,
  type PositionWatchStatus,
} from 'expo-location/next';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Button from '../../components/Button';
import Colors from '../../constants/Colors';
import {
  clearBackgroundFixesAsync,
  getBackgroundFixesAsync,
  type BackgroundFixEntry,
} from './backgroundLocationStore';
import { setGeofencingTaskListener, type GeofencingTaskEntry } from './geofencingTask';
import { setLocationTaskListener } from './locationTask';

const PERMISSION_SHAPE = '{ status, granted, canAskAgain, scope, accuracy, expires }';

const POSITION_SHAPE =
  '{ coordinates: { latitude, longitude }, timestamp, mocked,\n' +
  '  altitude, mslAltitude, speed, heading,\n' +
  '  horizontalAccuracy, verticalAccuracy, speedAccuracy, headingAccuracy }\n' +
  'Every field except coordinates, timestamp and mocked may be null.';

const ADDRESS_SHAPE =
  '[{ coordinates: { latitude, longitude }, name, formattedAddress,\n' +
  '   city, country, isoCountryCode }]\n' +
  'Every field except coordinates may be null. Empty array when nothing matches.';

const HEADING_SHAPE =
  '{ trueHeading, magneticHeading, accuracy, timestamp }\n' +
  'Headings in degrees clockwise from north, accuracy in degrees; trueHeading and accuracy may be null.';

const NOTIFICATION_PERMISSION_SHAPE = '{ status, granted, canAskAgain, expires }';

const SESSION_SHAPE = '{ state, stopOnTaskRemoved, unthrottled }';

const TASK_STATUS_SHAPE = '{ isRegistered, isRunning, lastError, lastFixAt }';

const GEOFENCING_EVENT_SHAPE = '{ identifier, state: "inside" | "outside", timestamp }';

// Apple Park and the default simulator location, so "Apple" or "City Run" in the Simulator's
// Features > Location menu flips the state of one of them.
const GEOFENCE_REGIONS: GeofencingRegion[] = [
  { identifier: 'apple-park', latitude: 37.3349, longitude: -122.009, radius: 200 },
  { identifier: 'san-francisco', latitude: 37.785834, longitude: -122.406417, radius: 500 },
];

const BACKGROUND_PROFILES: { label: string; profile: LocationProfile }[] = [
  { label: 'default', profile: LocationProfile.DEFAULT },
  { label: 'automotive', profile: LocationProfile.AUTOMOTIVE_NAVIGATION },
  { label: 'other nav', profile: LocationProfile.OTHER_NAVIGATION },
  { label: 'fitness', profile: LocationProfile.FITNESS },
  { label: 'airborne', profile: LocationProfile.AIRBORNE },
  { label: 'low power', profile: LocationProfile.LOW_POWER },
];

type LoggedFix = {
  n: number;
  latitude: number;
  longitude: number;
  at: number;
  source: string;
};

type LoggedGeofencingFix = {
  n: number;
  identifier: string;
  state: string;
  timestamp: number;
  at: number;
};

function formatClock(at: number) {
  const d = new Date(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// Newest on the left, so the interesting end is the one you see without scrolling.
function FixHistory({ fixes }: { fixes: LoggedFix[] }) {
  if (fixes.length === 0) {
    return <Text style={{ fontSize: 11, marginTop: 6 }}>No fixes recorded yet.</Text>;
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 8 }}
      contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
      {fixes.map((fix) => (
        <View key={fix.n} style={{ minWidth: 104 }}>
          <Text style={{ fontSize: 11, fontWeight: '700' }}>{`#${fix.n} ${fix.source}`}</Text>
          <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
            {fix.latitude.toFixed(5)}
          </Text>
          <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
            {fix.longitude.toFixed(5)}
          </Text>
          <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>{formatClock(fix.at)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function GeofencingFixHistory({ fixes }: { fixes: LoggedGeofencingFix[] }) {
  if (fixes.length === 0) {
    return <Text style={{ fontSize: 11, marginTop: 6 }}>No geofencing fixes recorded yet.</Text>;
  }
  return (
    <View style={{ width: '100%', marginTop: 8, gap: 4 }}>
      {fixes.map((fix) => (
        <Text key={fix.n} style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
          {`#${fix.n} ${fix.identifier} ${fix.state}  event ${formatClock(fix.timestamp)}  arrived ${formatClock(fix.at)}`}
        </Text>
      ))}
    </View>
  );
}

function BackgroundStatusView({ status }: { status: BackgroundTaskStatus | null }) {
  if (!status) {
    return (
      <Text style={{ fontSize: 11, marginTop: 6, width: '100%' }}>
        Status not read yet — press "updates status".
      </Text>
    );
  }
  return (
    <View style={{ width: '100%', marginTop: 8 }}>
      <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
        isRegistered: {String(status.isRegistered)}
      </Text>
      <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
        isRunning: {String(status.isRunning)}
      </Text>
      <Text style={{ fontSize: 11 }}>lastError: {status.lastError ?? '—'}</Text>
      <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
        lastFixAt: {status.lastFixAt == null ? '—' : formatClock(status.lastFixAt)}
      </Text>
    </View>
  );
}

// "held" is the gap between the fix timestamp and the moment the task callback ran, which is the
// only way to see the provider batching deliveries.
function BackgroundFixHistory({ entries }: { entries: BackgroundFixEntry[] }) {
  if (entries.length === 0) {
    return (
      <Text style={{ fontSize: 11, marginTop: 6, width: '100%' }}>
        No background fixes recorded yet.
      </Text>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 8 }}
      contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
      {entries.map((entry, index) => {
        const heldForSeconds = (entry.arrivedAt - entry.fixedAt) / 1000;
        return (
          <View key={`${entry.arrivedAt}-${index}`} style={{ minWidth: 112 }}>
            <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
              {entry.lat.toFixed(5)}
            </Text>
            <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
              {entry.lon.toFixed(5)}
            </Text>
            <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
              {`fix ${formatClock(entry.fixedAt)}`}
            </Text>
            <Text style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
              {`got ${formatClock(entry.arrivedAt)}`}
            </Text>
            <Text
              style={{
                fontSize: 11,
                fontVariant: ['tabular-nums'],
                color: heldForSeconds <= 10 ? '#2e7d32' : '#ed6c02',
              }}>
              {`held ${heldForSeconds.toFixed(1)}s`}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

function Section({
  title,
  note,
  right,
  children,
  footer,
}: {
  title: string;
  note: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
        <Text style={{ fontWeight: 'bold' }}>{title}</Text>
        {right}
      </View>
      <Text style={{ fontSize: 11, opacity: 0.7, marginBottom: 6 }}>{note}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</View>
      {footer}
    </View>
  );
}

// Fixed width and height so every button in the grid matches, regardless of label length.
// Button renders `children` in place of `title`, which is the only way to shrink the label.
function GridButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Button
      style={{ width: '23.5%' }}
      buttonStyle={{ width: '100%', height: 46, paddingHorizontal: 2 }}
      onPress={onPress}>
      <Text
        style={{
          color: '#ffffff',
          fontWeight: '700',
          fontSize: 10,
          textAlign: 'center',
        }}
        numberOfLines={2}>
        {label}
      </Text>
    </Button>
  );
}

// Green only for isSubscribed. Amber covers every state that is recoverable, and the raw
// flags say which one it is; grey means released, the one state you cannot come back from.
// isSubscribed is checked first on purpose: it is the one flag we observe rather than derive,
// so if the provider is feeding us the handle is alive no matter what the others claim.
function describeWatch(status: PositionWatchStatus | HeadingWatchStatus | null) {
  if (!status) {
    return { color: '#bdbdbd', label: 'no watcher' };
  }
  if (status.isSubscribed) {
    return { color: '#2e7d32', label: 'receiving' };
  }
  if (!status.isHandleAlive) {
    return { color: '#bdbdbd', label: 'released' };
  }
  if (status.isPaused) {
    return { color: '#ed6c02', label: 'paused' };
  }
  if (!status.isStarted) {
    return { color: '#ed6c02', label: 'no listener' };
  }
  if ('isInForeground' in status && !status.isInForeground) {
    return { color: '#ed6c02', label: 'backgrounded' };
  }
  return { color: '#ed6c02', label: 'not subscribed' };
}

function WatchIndicator({ status }: { status: PositionWatchStatus | HeadingWatchStatus | null }) {
  const { color, label } = describeWatch(status);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View
        style={{
          width: 11,
          height: 11,
          borderRadius: 6,
          backgroundColor: color,
          borderWidth: 1,
          borderColor: '#00000033',
        }}
      />
      <Text style={{ fontSize: 11, opacity: 0.8 }}>{label}</Text>
    </View>
  );
}

export default function LocationNextScreen() {
  const insets = useSafeAreaInsets();
  const [output, setOutput] = useState({
    actual: 'No output yet',
    expected: '',
  });
  const [watchStatus, setWatchStatus] = useState<PositionWatchStatus | null>(null);
  const watcher = useRef<PositionWatchHandle | null>(null);
  const [headingStatus, setHeadingStatus] = useState<HeadingWatchStatus | null>(null);
  const headingWatcher = useRef<HeadingWatchHandle | null>(null);
  const updates = useRef<LocationUpdatesHandle | null>(null);
  const geofencing = useRef<GeofencingHandle | null>(null);
  const fixCount = useRef(0);
  const [fixes, setFixes] = useState<LoggedFix[]>([]);
  const [showFixes, setShowFixes] = useState(false);
  const geofencingFixCount = useRef(0);
  const [geofencingFixes, setGeofencingFixes] = useState<LoggedGeofencingFix[]>([]);
  const [showGeofencingFixes, setShowGeofencingFixes] = useState(true);
  const [backgroundProfile, setBackgroundProfile] = useState(LocationProfile.DEFAULT);
  const [backgroundStatus, setBackgroundStatus] = useState<BackgroundTaskStatus | null>(null);
  const [backgroundFixes, setBackgroundFixes] = useState<BackgroundFixEntry[]>([]);
  const [showBackgroundFixes, setShowBackgroundFixes] = useState(false);

  const refreshBackgroundFixesAsync = async () => {
    setBackgroundFixes(await getBackgroundFixesAsync());
  };

  // The task writes while the screen is gone, so re-read on focus rather than on mount.
  useFocusEffect(
    useCallback(() => {
      refreshBackgroundFixesAsync();
    }, [])
  );

  // Every Position the screen sees goes through here, whatever produced it.
  const recordFix = (position: Position, source: string) => {
    fixCount.current += 1;
    const n = fixCount.current;
    setFixes((previous) =>
      [
        {
          n,
          latitude: position.coordinates.latitude,
          longitude: position.coordinates.longitude,
          at: Date.now(),
          source,
        },
        ...previous,
      ].slice(0, 200)
    );
  };

  useEffect(() => {
    setLocationTaskListener((message) =>
      setOutput({ actual: `[task] ${message}`, expected: 'One call per delivered position.' })
    );
    setGeofencingTaskListener((entry: GeofencingTaskEntry) => {
      if ('error' in entry) {
        setOutput({
          actual: `[geofencing task] Error: ${entry.error}`,
          expected: `${GEOFENCING_EVENT_SHAPE}\nOne call per region state change.`,
        });
        return;
      }
      setOutput({
        actual: `[geofencing task] ${JSON.stringify(entry.event, null, 2)}`,
        expected: `${GEOFENCING_EVENT_SHAPE}\nOne call per region state change.`,
      });
      geofencingFixCount.current += 1;
      const n = geofencingFixCount.current;
      setGeofencingFixes((previous) =>
        [
          {
            n,
            identifier: entry.event.identifier,
            state: entry.event.state,
            timestamp: entry.event.timestamp,
            at: Date.now(),
          },
          ...previous,
        ].slice(0, 200)
      );
    });
    return () => {
      setLocationTaskListener(null);
      setGeofencingTaskListener(null);
      watcher.current?.dispose();
      watcher.current = null;
      headingWatcher.current?.dispose();
      headingWatcher.current = null;
    };
  }, []);

  // Polled rather than tracked locally, so the dot also catches changes the native side makes
  // on its own — it drops the subscription when the activity goes to the background.
  useEffect(() => {
    const id = setInterval(() => {
      setWatchStatus(watcher.current ? watcher.current.status() : null);
      setHeadingStatus(headingWatcher.current ? headingWatcher.current.status() : null);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Without this the optional chain on a missing watcher yields undefined, which the output
  // pane renders as "done" — indistinguishable from a call that actually succeeded.
  const withWatcher =
    <T,>(action: (handle: PositionWatchHandle) => T) =>
    async () => {
      if (!watcher.current) {
        return 'no watcher yet — press start first';
      }
      return action(watcher.current);
    };

  const withHeadingWatcher =
    <T,>(action: (handle: HeadingWatchHandle) => T) =>
    async () => {
      if (!headingWatcher.current) {
        return 'no heading watcher yet — press start first';
      }
      return action(headingWatcher.current);
    };

  const run = (label: string, expected: string, action: () => Promise<unknown>) => async () => {
    setOutput({ actual: `[${label}] waiting for the result…`, expected });
    try {
      const result = await action();
      setOutput({
        actual: `[${label}] ${result === undefined ? 'done' : JSON.stringify(result, null, 2)}`,
        expected,
      });
    } catch (error) {
      setOutput({ actual: `[${label}] ${String(error)}`, expected });
      Alert.alert('Error', String(error));
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16 }}>
        {Platform.OS === 'android' && (
          <Section
            title="Providers"
            note="Android only — iOS has a single CoreLocation source, so there is nothing to pick. Swap the backend serving positions, then press 'selected name' to confirm. Set this first: every call below uses the selected provider.">
            <GridButton
              label="use GMS"
              onPress={run(
                'provider',
                'done. This is the default, so it is a no-op on a fresh screen.\n"selected name" then returns "GMS".\nNeeds Google Play Services on the device.',
                async () => Location.setLocationProvider(LocationProvider.Gms())
              )}
            />
            <GridButton
              label="use Android"
              onPress={run(
                'provider',
                'done. "selected name" then returns "Android".\nTalks to LocationManager directly, so it also works with no Play Services.',
                async () => Location.setLocationProvider(LocationProvider.Android())
              )}
            />
            <GridButton
              label="use Fallback"
              onPress={run(
                'provider',
                'done. "selected name" then returns\n"Fallback: GMS -> Android".\nEach call tries GMS first and drops to Android only when GMS reports itself unavailable.',
                async () =>
                  Location.setLocationProvider(
                    LocationProvider.Fallback([LocationProvider.Gms(), LocationProvider.Android()])
                  )
              )}
            />
            <GridButton
              label="selected name"
              onPress={run(
                'provider',
                'Synchronous, returns immediately.\n"GMS" by default. "Android", or\n"Fallback: GMS -> Android" after setLocationProvider.',
                async () => Location.getSelectedLocationProviderName()
              )}
            />
          </Section>
        )}

        <Section
          title="Permissions"
          note="Grant foreground access first — getPosition and watchPosition both refuse without it.">
          <GridButton
            label="get foreground"
            onPress={run(
              'permissions',
              `${PERMISSION_SHAPE}\nReturns immediately; no dialog.\nBefore any request: status "undetermined", granted false, scope "notGranted".`,
              Location.getForegroundPermissions
            )}
          />
          <GridButton
            label="request foreground"
            onPress={run(
              'permissions',
              `${PERMISSION_SHAPE}\nResolves once you answer the system dialog.\nAfter Allow: status "granted", granted true, scope "whenInUse", accuracy "full".`,
              () => Location.requestForegroundPermissions()
            )}
          />
          <GridButton
            label="get background"
            onPress={run(
              'permissions',
              `${PERMISSION_SHAPE}\nReturns immediately; no dialog.\nscope "always" only once background access is granted.`,
              Location.getBackgroundPermissions
            )}
          />
          <GridButton
            label="request background"
            onPress={run(
              'permissions',
              `${PERMISSION_SHAPE}\nAndroid 11+ cannot prompt directly. Expect "denied" until\n"Allow all the time" is set in Settings.`,
              Location.requestBackgroundPermissions
            )}
          />
          <GridButton
            label="get notification"
            onPress={run(
              'permissions',
              `${NOTIFICATION_PERMISSION_SHAPE}\nReturns immediately; no dialog.\nGoverns only whether the foreground service notification is visible.`,
              Location.getNotificationPermissions
            )}
          />
          <GridButton
            label="request notification"
            onPress={run(
              'permissions',
              `${NOTIFICATION_PERMISSION_SHAPE}\nShows a dialog on Android 13 and later.\nThe foreground service runs whether or not this is granted.`,
              Location.requestNotificationPermissions
            )}
          />
        </Section>

        <Section
          title="Location button"
          note="The system button. A tap asks for the precise location without the app calling requestForegroundPermissions.">
          <LocationButton
            text={{
              ios: LocationButtonIOSText.SHARE_CURRENT_LOCATION,
              android: LocationButtonAndroidText.SHARE_PRECISE_LOCATION,
            }}
            onPermissionResult={run(
              'location button',
              `${PERMISSION_SHAPE}\nOn iOS, the grant lasts until the app is no longer in use, like "Allow Once".`,
              Location.getForegroundPermissions
            )}
            onError={({ message }) => Alert.alert('LocationButton', message)}
          />
        </Section>

        <Section title="Position" note="A single fix, using the currently selected provider.">
          <GridButton
            label="getPosition"
            onPress={run(
              'position',
              `${POSITION_SHAPE}\nAsks for AUTOMOTIVE_NAVIGATION (high accuracy) and no cached fix.\nWaits up to the default 30 s timeout. null if no fix is available.`,
              async () => {
                const position = await Location.getPosition({
                  profile: LocationProfile.AUTOMOTIVE_NAVIGATION,
                  maxCachedAge: 0,
                });
                if (position) {
                  recordFix(position, 'getPosition');
                }
                return position;
              }
            )}
          />
          <GridButton
            label="last known"
            onPress={run(
              'position',
              `${POSITION_SHAPE}\ntimeout 0: returns the last known location of any age, without a new request.\nnull when the device has none.`,
              async () => {
                const position = await Location.getPosition({ timeout: 0 });
                if (position) {
                  recordFix(position, 'lastKnown');
                }
                return position;
              }
            )}
          />
        </Section>

        <Section
          title="Watcher"
          note="start creates the watcher; the rest act on that one handle. The dot tracks isSubscribed; only dispose turns it grey."
          right={<WatchIndicator status={watchStatus} />}>
          <GridButton
            label="start"
            onPress={run(
              'watcher',
              'done right away, then a Position as fast as the device supplies one.\n' +
                'AUTOMOTIVE_NAVIGATION (high accuracy) with the interval pushed to 0.5s.\nThe first fix can still take several seconds.',
              async () => {
                watcher.current?.dispose();
                watcher.current = null;
                const handle = Location.watchPosition({
                  profile: LocationProfile.AUTOMOTIVE_NAVIGATION,
                  onPosition: (position) => {
                    recordFix(position, 'watcher');
                    setOutput({
                      actual: `[watcher] ${JSON.stringify(position, null, 2)}`,
                      expected: POSITION_SHAPE,
                    });
                  },
                  onError: (error) =>
                    setOutput({
                      actual: `[watcher] ${error.code}: ${error.message}`,
                      expected: 'An error code and message from the provider.',
                    }),
                });
                // The profile caps out at 1s; withInterval stages a faster one and restart
                // re-subscribes with it.
                handle.withInterval(0.5).restart();
                watcher.current = handle;
              }
            )}
          />
          <GridButton
            label="pause"
            onPress={run(
              'watcher',
              'done. Updates stop, the dot goes amber.\nisSubscribed false, isPaused true, isHandleAlive still true.',
              withWatcher((handle) => handle.pause())
            )}
          />
          <GridButton
            label="resume"
            onPress={run(
              'watcher',
              'Immediate. true if it re-subscribed, false if it could not.',
              withWatcher((handle) => handle.resume())
            )}
          />
          <GridButton
            label="status"
            onPress={run(
              'watcher',
              'Immediate. { isSubscribed, isHandleAlive, isStarted, isPaused, isInForeground }.\nisSubscribed = sending now; isHandleAlive = can be made to send again.',
              withWatcher((handle) => handle.status())
            )}
          />
          <GridButton
            label="restart"
            onPress={run(
              'watcher',
              'Immediate. true if it re-subscribed with the staged parameters,\nfalse if nothing changed.',
              withWatcher((handle) => handle.restart())
            )}
          />
          <GridButton
            label="dispose"
            onPress={run(
              'watcher',
              'done. isHandleAlive goes false — the one state the handle cannot come back from.',
              async () => {
                watcher.current?.dispose();
                watcher.current = null;
              }
            )}
          />
        </Section>

        <Section
          title="Heading"
          note="iOS: the simulator has no magnetometer, so start throws there; use a device. trueHeading stays null until CoreLocation has a location fix, which needs foreground access. Android: trueHeading needs foreground access. When the watcher is created or restarted, it takes a position up to 1 hour old, or asks for one low-power fix for up to 60 s. trueHeading stays null until a position is known."
          right={<WatchIndicator status={headingStatus} />}>
          <GridButton
            label="start"
            onPress={run(
              'heading',
              `done right away, then a Heading whenever it changes by 1° or more.\n${HEADING_SHAPE}`,
              async () => {
                headingWatcher.current?.dispose();
                headingWatcher.current = null;
                headingWatcher.current = Location.watchHeading({
                  onHeading: (heading) =>
                    setOutput({
                      actual: `[heading] ${JSON.stringify(heading, null, 2)}`,
                      expected: HEADING_SHAPE,
                    }),
                  onError: (error) =>
                    setOutput({
                      actual: `[heading] ${error.code}: ${error.message}`,
                      expected: 'An error code and message from the heading source.',
                    }),
                });
              }
            )}
          />
          <GridButton
            label="pause"
            onPress={run(
              'heading',
              'done. Updates stop, the dot goes amber.\nisSubscribed false, isPaused true, isHandleAlive still true.',
              withHeadingWatcher((handle) => handle.pause())
            )}
          />
          <GridButton
            label="resume"
            onPress={run(
              'heading',
              'Immediate. true if it re-subscribed, false if it could not.',
              withHeadingWatcher((handle) => handle.resume())
            )}
          />
          <GridButton
            label="true heading off"
            onPress={run(
              'heading',
              'Immediate. true once re-subscribed. The watcher stops using location for trueHeading.',
              withHeadingWatcher((handle) => handle.withTrueHeading(false).restart())
            )}
          />
          <GridButton
            label="true heading on"
            onPress={run(
              'heading',
              'Immediate. true once re-subscribed. The watcher uses location again.\nNeeds foreground access; trueHeading can still be null.',
              withHeadingWatcher((handle) => handle.withTrueHeading(true).restart())
            )}
          />
          <GridButton
            label="filter 10°"
            onPress={run(
              'heading',
              'Immediate. true once re-subscribed with a 10° filter:\nupdates now arrive only after the heading moves by 10° or more.',
              withHeadingWatcher((handle) => handle.withFilter(10).restart())
            )}
          />
          <GridButton
            label="status"
            onPress={run(
              'heading',
              'Immediate. { isSubscribed, isHandleAlive, isStarted, isPaused, isInForeground }.\nAndroid adds canDeliverUpdates and areUpdatesAllowed.',
              withHeadingWatcher((handle) => handle.status())
            )}
          />
          <GridButton
            label="dispose"
            onPress={run(
              'heading',
              'done. isHandleAlive goes false — the one state the handle cannot come back from.',
              async () => {
                headingWatcher.current?.dispose();
                headingWatcher.current = null;
              }
            )}
          />
        </Section>

        <Section
          title="Location services"
          note="The system location toggle, not a permission. The prompt differs per provider, so pick one above first.">
          <GridButton
            label="is enabled?"
            onPress={run(
              'services',
              'true or false. Synchronous, so it returns immediately.\nReports the device toggle, independent of app permissions.',
              async () => Location.hasLocationServicesEnabled()
            )}
          />
          <GridButton
            label="enable"
            onPress={run(
              'services',
              'true immediately if services are already on.\n' +
                'GMS provider: an in-app "Turn on location?" dialog — true on OK, false on No thanks.\n' +
                'Android provider: leaves the app for the system Settings screen; the result arrives when you navigate back.\n' +
                'Throws if a prompt is already pending.',
              async () => Location.enableLocationServices()
            )}
          />
        </Section>

        <Section
          title="Geocoding"
          note="No permission needed, but the device must be online. Android also needs a geocoding backend (Google Play Services).">
          <GridButton
            label="geocode"
            onPress={run(
              'geocode',
              `${ADDRESS_SHAPE}\nOne entry near 50.0617, 19.9373 with city "Kraków", isoCountryCode "PL".`,
              () => Location.geocode('Rynek Główny 1, Kraków')
            )}
          />
          <GridButton
            label="geocode de-DE"
            onPress={run(
              'geocode',
              `${ADDRESS_SHAPE}\nSame place, text fields in German: city "Krakau", country "Polen".`,
              () => Location.geocode('Rynek Główny 1, Kraków', { locale: 'de-DE' })
            )}
          />
          <GridButton
            label="reverse"
            onPress={run(
              'reverseGeocode',
              `${ADDRESS_SHAPE}\nStreet-level address on Rynek Główny, city "Kraków", country "Poland".`,
              () => Location.reverseGeocode({ latitude: 50.0617, longitude: 19.9373 })
            )}
          />
          <GridButton
            label="reverse de-DE"
            onPress={run(
              'reverseGeocode',
              `${ADDRESS_SHAPE}\nSame place, text fields in German: country "Polen".\nAndroid: only if the geocoder backend has German data.`,
              () =>
                Location.reverseGeocode(
                  { latitude: 50.0617, longitude: 19.9373 },
                  { locale: 'de-DE' }
                )
            )}
          />
        </Section>

        <Section
          title="Background updates"
          note="Durable background task. Positions arrive through the task listener and are written to storage, so they survive the process dying. Pick a profile first: it sets both the update interval and the delay the provider may batch fixes by."
          right={
            <Text style={{ fontSize: 11, opacity: 0.8 }}>{`profile: ${backgroundProfile}`}</Text>
          }
          footer={<BackgroundStatusView status={backgroundStatus} />}>
          {BACKGROUND_PROFILES.map(({ label, profile }) => (
            <GridButton
              key={profile}
              label={backgroundProfile === profile ? `• ${label}` : label}
              onPress={() => setBackgroundProfile(profile)}
            />
          ))}
          <GridButton
            label="updates start"
            onPress={run(
              'updates',
              'Registers the task; resolves with nothing.\n' +
                'Throws without the background permission, or without\n' +
                'RECEIVE_BOOT_COMPLETED in the merged manifest.',
              () => {
                updates.current ??= new LocationUpdatesHandle();
                return updates.current.withProfile(backgroundProfile).start();
              }
            )}
          />
          <GridButton
            label="updates stop"
            onPress={run(
              'updates',
              'Unregisters the task; resolves with nothing.\nDoes nothing when no task is registered.',
              () => {
                updates.current ??= new LocationUpdatesHandle();
                return updates.current.stop();
              }
            )}
          />
          <GridButton
            label="updates status"
            onPress={run(
              'updates',
              `${TASK_STATUS_SHAPE}\nProcess-local: lastError and lastFixAt reset when the process is recreated,\neven while the task stays registered.`,
              async () => {
                updates.current ??= new LocationUpdatesHandle();
                const status = updates.current.status();
                setBackgroundStatus(status);
                return status;
              }
            )}
          />
        </Section>

        <Section
          title="Geofencing"
          note="Durable region monitoring; events arrive through the geofencing task. Needs the background permission, and precise location on Android. iOS Simulator: Features > Location > Apple or City Run flips the state of one of the two regions.">
          <GridButton
            label="geofence start"
            onPress={run(
              'geofencing',
              'Registers the monitoring; resolves with nothing.\n' +
                'Then an event per region as the system determines its state.\n' +
                'Throws without the background permission or with location services off.',
              () => {
                geofencing.current ??= new GeofencingHandle();
                return geofencing.current.start(GEOFENCE_REGIONS);
              }
            )}
          />
          <GridButton
            label="geofence one"
            onPress={run(
              'geofencing',
              'done. Replaces the monitored set with apple-park only;\nsan-francisco stops delivering events.',
              () => {
                geofencing.current ??= new GeofencingHandle();
                return geofencing.current.start(GEOFENCE_REGIONS.slice(0, 1));
              }
            )}
          />
          <GridButton
            label="geofence stop"
            onPress={run(
              'geofencing',
              'Unregisters the monitoring; resolves with nothing.\nDoes nothing when not started.',
              () => {
                geofencing.current ??= new GeofencingHandle();
                return geofencing.current.stop();
              }
            )}
          />
          <GridButton
            label="has started?"
            onPress={run(
              'geofencing',
              'true after start, false after stop.\nSurvives an app restart, so true again on relaunch until stop is called.',
              () => {
                geofencing.current ??= new GeofencingHandle();
                return geofencing.current.hasStarted();
              }
            )}
          />
        </Section>

        <Section
          title="Geofencing fixes"
          note="Every event the geofencing task received, newest first. 'event' is the event's own timestamp, 'arrived' is when the task ran; the same event timestamp twice means CoreLocation re-sent it."
          footer={showGeofencingFixes ? <GeofencingFixHistory fixes={geofencingFixes} /> : null}>
          <GridButton
            label={showGeofencingFixes ? 'hide list' : `show list (${geofencingFixes.length})`}
            onPress={() => setShowGeofencingFixes((previous) => !previous)}
          />
          <GridButton
            label="clear list"
            onPress={() => {
              geofencingFixCount.current = 0;
              setGeofencingFixes([]);
            }}
          />
        </Section>

        <Section
          title="Foreground session"
          note="Keeps background tasks unthrottled and watchers alive while the app is backgrounded. Start it from the foreground.">
          <GridButton
            label="session start"
            onPress={run(
              'session',
              'Resolves once the service is promoted.\n' +
                'A notification appears when POST_NOTIFICATIONS is granted; the service runs either way.\n' +
                'Throws when no service is running and the app is in the background.',
              () =>
                Location.ensureBackgroundSessionStarted({
                  notificationTitle: 'Tracking your route',
                  notificationBody: 'Tap to return to the app',
                })
            )}
          />
          <GridButton
            label="session stop"
            onPress={run(
              'session',
              'Stops the service and clears the persisted configuration,\nso it is not restarted when the app next enters the foreground.',
              () => Location.stopBackgroundSession()
            )}
          />
          <GridButton
            label="session status"
            onPress={run(
              'session',
              `${SESSION_SHAPE}\nstate "PROMOTED" while running, "NOT_RUNNING" after stop.\nunthrottled is true while promoted, and always true below Android 8.`,
              async () => Location.getBackgroundSessionStatus()
            )}
          />
        </Section>

        <Section
          title="Background fix history"
          note="Every fix the background task wrote to storage, newest first. 'held' is the gap between the fix timestamp and the moment the callback ran, so a large gap means the provider batched the delivery. Reloaded whenever the screen regains focus."
          footer={showBackgroundFixes ? <BackgroundFixHistory entries={backgroundFixes} /> : null}>
          <GridButton
            label={showBackgroundFixes ? 'hide list' : `show list (${backgroundFixes.length})`}
            onPress={() => {
              refreshBackgroundFixesAsync();
              setShowBackgroundFixes((previous) => !previous);
            }}
          />
          <GridButton label="refresh list" onPress={() => refreshBackgroundFixesAsync()} />
          <GridButton
            label="clear list"
            onPress={async () => {
              await clearBackgroundFixesAsync();
              setBackgroundFixes([]);
            }}
          />
        </Section>

        <Section
          title="Fix history"
          note="Every Position this screen has received, newest first, from the watcher and from getPosition. Useful for eyeballing the real interval between fixes."
          footer={showFixes ? <FixHistory fixes={fixes} /> : null}>
          <GridButton
            label={showFixes ? 'hide list' : `show list (${fixes.length})`}
            onPress={() => setShowFixes((previous) => !previous)}
          />
          <GridButton
            label="clear list"
            onPress={() => {
              fixCount.current = 0;
              setFixes([]);
            }}
          />
        </Section>
      </ScrollView>

      <ScrollView
        style={{
          flexGrow: 0,
          maxHeight: '35%',
          borderTopWidth: 4,
          borderTopColor: Colors.border,
        }}
        contentContainerStyle={{
          flexDirection: 'row',
          gap: 12,
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 16 + insets.bottom,
        }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 'bold', marginBottom: 4 }}>Actual</Text>
          <Text style={{ fontSize: 11 }}>{output.actual}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 'bold', marginBottom: 4 }}>Expected</Text>
          <Text style={{ fontSize: 11 }}>{output.expected || '—'}</Text>
        </View>
      </ScrollView>
    </View>
  );
}
