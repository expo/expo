import {
  Button,
  Column,
  Host,
  SupportingPaneScaffold,
  type SupportingPaneScaffoldRef,
  type SupportingPaneScaffoldRole,
  Text,
  type ThreePaneScaffoldValue,
} from '@expo/ui/jetpack-compose';
import { fillMaxSize, padding } from '@expo/ui/jetpack-compose/modifiers';
import * as React from 'react';
import { useState } from 'react';

export default function SupportingPaneScaffoldScreen() {
  const [scaffold, setScaffold] = useState<SupportingPaneScaffoldRef | null>(null);
  const [value, setValue] = useState<ThreePaneScaffoldValue<SupportingPaneScaffoldRole> | null>(
    null
  );
  const [topic, setTopic] = useState<string | null>(null);
  const [backResult, setBackResult] = useState<string>('-');

  return (
    <Host style={{ flex: 1 }}>
      <SupportingPaneScaffold
        ref={setScaffold}
        onScaffoldValueChange={setValue}
        onCurrentDestinationChange={(destination) => setTopic(destination.contentKey ?? null)}>
        <SupportingPaneScaffold.MainPane>
          <Column modifiers={[fillMaxSize(), padding(16, 8, 16, 8)]}>
            <Text>{`main: ${value?.main ?? '-'}, supporting: ${value?.supporting ?? '-'}`}</Text>
            <Text style={{ typography: 'headlineMedium' }}>Main pane</Text>
            {['Weather', 'Traffic'].map((item) => (
              <Button key={item} onClick={() => scaffold?.navigateTo('supporting', item)}>
                <Text>{`Show ${item}`}</Text>
              </Button>
            ))}
            <Button onClick={async () => setBackResult(String(await scaffold?.navigateBack()))}>
              <Text>{`navigateBack() → ${backResult}`}</Text>
            </Button>
          </Column>
        </SupportingPaneScaffold.MainPane>
        <SupportingPaneScaffold.SupportingPane>
          <Column modifiers={[fillMaxSize(), padding(16, 16, 16, 16)]}>
            <Text style={{ typography: 'headlineMedium' }}>Supporting pane</Text>
            <Text>{topic ?? 'No topic selected'}</Text>
            <Button onClick={() => scaffold?.navigateBack()}>
              <Text>navigateBack()</Text>
            </Button>
          </Column>
        </SupportingPaneScaffold.SupportingPane>
      </SupportingPaneScaffold>
    </Host>
  );
}
