import Constants from 'expo-constants';
import { openDatabaseSync } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

// FTS5 is on only when the SQLite amalgamation is compiled with expo-sqlite's flags, which
// SwiftPM must take from the package's shim header rather than from the podspec.
function probeSQLite(): string {
  try {
    const db = openDatabaseSync(':memory:');
    db.execSync('CREATE VIRTUAL TABLE t USING fts5(x)');
    db.runSync('INSERT INTO t (x) VALUES (?)', 'swift package manager');
    const matches = db.getAllSync('SELECT x FROM t WHERE t MATCH ?', 'package');
    db.closeSync();
    return matches.length === 1
      ? `SQLITE_PROBE: ok ${matches.length}`
      : `SQLITE_PROBE: error expected 1 match, got ${matches.length}`;
  } catch (error) {
    return `SQLITE_PROBE: error ${error instanceof Error ? error.message : String(error)}`;
  }
}

// The embedded app config is what this fixture exists to verify: under SwiftPM
// nothing writes `EXConstants.bundle/app.config` unless the autolinking plugin
// contributes a build-time script phase, and `expoConfig` is null without it.
export default function App() {
  const config = Constants.expoConfig;
  const [sqliteProbe] = useState(probeSQLite);
  // .github/scripts/ios-swiftpm-app-launch.sh waits for this exact line in the device log.
  useEffect(() => console.log('MINIMAL_SWIFTPM_JS_READY'), []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{config?.name ?? 'minimal-swiftpm'}</Text>
      <Text style={config ? styles.ok : styles.missing}>
        {config
          ? `Embedded app config found — Expo SDK ${config.sdkVersion}`
          : 'Embedded app config MISSING'}
      </Text>
      <Text
        testID="sqlite-probe"
        style={sqliteProbe.startsWith('SQLITE_PROBE: ok') ? styles.ok : styles.missing}>
        {sqliteProbe}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  title: { fontSize: 20, fontWeight: '600' },
  ok: { fontSize: 15, color: '#137333', textAlign: 'center' },
  missing: { fontSize: 15, color: '#c5221f', fontWeight: '600', textAlign: 'center' },
});
