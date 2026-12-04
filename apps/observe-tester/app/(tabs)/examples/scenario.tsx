import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { ObserveScenario } from '@/components/ObserveScenario';
import { e2eNavigation } from '@/utils/observeConfig';
import { getTestCase, type TestCaseId } from '@/utils/test-cases';
import { useTheme } from '@/utils/theme';

export default function TestCaseScreen() {
  const {
    id,
    runId: requestedRunId,
    phase,
  } = useLocalSearchParams<{
    id: TestCaseId;
    runId?: string;
    phase?: string;
  }>();
  const testCase = getTestCase(id);
  const theme = useTheme();
  const [runId] = useState(
    () => `observe-manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  if (!testCase) return <Redirect href="/examples" />;
  const automationRunId =
    e2eNavigation === 'router' && (id === 'router' || id === 'ignored')
      ? requestedRunId
      : undefined;

  let requirement: string | undefined;
  if (Platform.OS === 'web') {
    requirement = 'Open this case in a native Observe Tester build.';
  } else if (id === 'offline' && Platform.OS !== 'android') {
    requirement = 'Offline recovery runs on Android.';
  } else if (id === 'react-navigation' && e2eNavigation !== 'react-navigation') {
    requirement =
      'Build Observe Tester with OBSERVE_E2E_NAVIGATION=react-navigation to run this case.';
  } else if ((id === 'router' || id === 'ignored') && e2eNavigation === 'react-navigation') {
    requirement = 'Use the Expo Router build to run this case.';
  }

  return (
    <>
      <Stack.Screen options={{ title: testCase.title }} />
      {requirement ? (
        <View style={{ flex: 1, padding: 24, backgroundColor: theme.background.screen }}>
          <Text style={{ color: theme.text.default }}>{requirement}</Text>
        </View>
      ) : (
        <ObserveScenario
          key={automationRunId ?? id}
          runId={automationRunId ?? runId}
          scenario={id === 'offline' ? 'background' : id}
          phase={automationRunId ? phase : undefined}
          instructions={automationRunId ? undefined : testCase.instructions}
        />
      )}
    </>
  );
}
