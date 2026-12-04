import { Redirect, useLocalSearchParams } from 'expo-router';

import { ObserveScenario } from '@/components/ObserveScenario';
import { e2eNavigation } from '@/utils/observeConfig';
import type { Scenario } from '@/utils/test-cases';

export default function ObserveScenarioRoute() {
  const { runId, scenario, phase, networkUrl, imageUrl } = useLocalSearchParams<{
    runId: string;
    scenario: Scenario;
    phase?: string;
    networkUrl?: string;
    imageUrl?: string;
  }>();
  if (!e2eNavigation || !runId || !scenario) return <Redirect href="/" />;

  return (
    <ObserveScenario
      key={`${runId}:${scenario}:${phase}`}
      runId={runId}
      scenario={scenario}
      phase={phase}
      networkUrl={networkUrl}
      imageUrl={imageUrl}
    />
  );
}
