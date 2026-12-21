import { Observe } from 'expo-observe';
import { useGlobalSearchParams } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/components/Button';
import { useTheme } from '@/utils/theme';

// Demonstrates the public `Observe.reportError` API: reporting an error your own code caught and
// handled. Unlike the JavaScript errors section (which exercises the automatic global handler and
// error boundary), these are explicit reports a developer makes from a `try`/`catch`, recorded as
// non-fatal `exception` events.

// A realistic caught-and-handled failure: a network call throws, the app recovers, and reports it.
function reportCaughtError() {
  try {
    throw new Error('Failed to sync cart: request timed out');
  } catch (error) {
    Observe.reportError(error);
  }
}

// `Observe.reportError` accepts any thrown value, not just `Error`. A non-`Error` throw is
// stringified into the message and carries no stacktrace.
function reportNonError() {
  try {
    throw 'unexpected string rejection';
  } catch (error) {
    Observe.reportError(error);
  }
}

// Attributes go on this error only. An E2E link adds its run ID, so the test can filter by it.
function reportErrorWithAttributes(runId: string | undefined) {
  Observe.reportError(new Error('Failed to load order: request was rejected'), {
    attributes: { 'api.operation': 'loadOrder', ...(runId && { 'e2e.run_id': runId }) },
  });
}

export function ReportErrorSection() {
  const theme = useTheme();
  const { runId } = useGlobalSearchParams<{ runId?: string }>();

  return (
    <>
      <Text style={[styles.sectionTitle, { color: theme.text.default }]}>Report caught errors</Text>
      <Text style={[styles.sectionHint, { color: theme.text.secondary }]}>
        Report an error your code caught and handled with `Observe.reportError`. Each is recorded as
        a non-fatal `exception` event in the current session.
      </Text>
      <Button
        title="Report a caught Error"
        testID="report-error-caught"
        description="try/catch around a real Error, reported with its stacktrace"
        onPress={reportCaughtError}
        theme="secondary"
      />
      <Button
        title="Report a non-Error throw"
        testID="report-error-non-error"
        description="A thrown string, stringified into the message with no stacktrace"
        onPress={reportNonError}
        theme="secondary"
      />
      <Button
        title="Report an Error with attributes"
        testID="report-error-attributes"
        description="Attributes on this error only, which you can filter errors by"
        onPress={() => reportErrorWithAttributes(runId)}
        theme="secondary"
      />
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  sectionHint: {
    fontSize: 13,
    marginBottom: 16,
  },
});
