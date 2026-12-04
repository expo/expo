import { Observe, useObserve } from 'expo-observe';
import { AppMetrics } from 'expo-observe/debug';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Button } from '@/components/Button';
import { CrashReportsSection } from '@/components/CrashReportsSection';
import { Divider } from '@/components/Divider';
import { GlobalAttributesSection } from '@/components/GlobalAttributesSection';
import { HangsSection } from '@/components/HangsSection';
import { JSAnimation } from '@/components/JSAnimation';
import { JSErrorsSection } from '@/components/JSErrorsSection';
import { LogEventsSection } from '@/components/LogEventsSection';
import { NetworkRequestObserverSection } from '@/components/NetworkRequestObserverSection';
import { RenderErrorSection } from '@/components/RenderErrorSection';
import { ReportErrorSection } from '@/components/ReportErrorSection';
import { StoredDataSection } from '@/components/StoredDataSection';
import CrashTester from '@/modules/crash-tester';
import { useTheme } from '@/utils/theme';

export default function Debug() {
  const theme = useTheme();
  const [showAnimation, setShowAnimation] = useState(false);

  const { workflowRunId } = useLocalSearchParams<{ workflowRunId?: string }>();
  const [dispatchedRunId, setDispatchedRunId] = useState<string>();

  const { markInteractive } = useObserve();

  useEffect(() => {
    setTimeout(() => {
      markInteractive();
    }, 1000);
  }, []);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background.screen }}
      contentContainerStyle={styles.container}>
      {typeof workflowRunId === 'string' && workflowRunId ? (
        <Button
          title={dispatchedRunId === workflowRunId ? 'Event dispatched' : 'Send workflow event'}
          testID={
            dispatchedRunId === workflowRunId ? 'workflow-event-dispatched' : 'send-workflow-event'
          }
          onPress={async () => {
            Observe.logEvent('workflow-check', { attributes: { run_id: workflowRunId } });
            const session = AppMetrics.getMainSession();
            // Android writes logEvent records asynchronously.
            for (let attempt = 0; attempt < 50; attempt++) {
              const logs = await session.getLogs();
              if (
                logs.some(
                  (log) => log.name === 'workflow-check' && log.attributes?.run_id === workflowRunId
                )
              ) {
                await Observe.dispatchEvents();
                setDispatchedRunId(workflowRunId);
                return;
              }
              await new Promise((resolve) => setTimeout(resolve, 100));
            }
          }}
        />
      ) : null}
      <StoredDataSection />
      <Divider />
      <LogEventsSection />
      <Divider />
      <NetworkRequestObserverSection />
      <Divider />
      <CrashReportsSection />
      {CrashTester != null ? <Divider /> : null}
      <HangsSection />
      <JSErrorsSection />
      <Divider />
      <ReportErrorSection />
      <Divider />
      <RenderErrorSection />
      <Divider />
      <GlobalAttributesSection />
      <Divider />
      <Button
        title={showAnimation ? 'Hide JS Animation' : 'Show JS Animation'}
        onPress={() => setShowAnimation(!showAnimation)}
        theme="secondary"
      />
      {showAnimation && <JSAnimation />}
      <Button
        title="Log main session to console"
        onPress={async () => {
          const session = AppMetrics.getMainSession();
          const [metrics, logs, isActive, endDate] = await Promise.all([
            session.getMetrics(),
            session.getLogs(),
            session.isActive(),
            session.getEndDate(),
          ]);
          console.log(
            JSON.stringify(
              {
                id: session.id,
                type: session.type,
                startDate: session.startDate,
                endDate,
                isActive,
              },
              null,
              2
            )
          );
          console.log(JSON.stringify(metrics, null, 2));
          console.log(JSON.stringify(logs, null, 2));
        }}
        theme="secondary"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
  },
});
