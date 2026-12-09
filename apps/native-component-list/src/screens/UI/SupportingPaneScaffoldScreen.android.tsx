import {
  Button,
  Column,
  Host,
  Row,
  SupportingPaneScaffold,
  type SupportingPaneScaffoldRef,
  type SupportingPaneScaffoldRole,
  Switch,
  Text,
  type ThreePaneScaffoldValue,
} from '@expo/ui/jetpack-compose';
import { fillMaxSize, padding, weight } from '@expo/ui/jetpack-compose/modifiers';
import * as React from 'react';
import { useState } from 'react';

export default function SupportingPaneScaffoldScreen() {
  const [scaffold, setScaffold] = useState<SupportingPaneScaffoldRef | null>(null);
  const [value, setValue] = useState<ThreePaneScaffoldValue<SupportingPaneScaffoldRole> | null>(
    null
  );
  const [topic, setTopic] = useState<string | null>(null);
  const [backResult, setBackResult] = useState<string>('-');
  const [strategy, setStrategy] = useState<'reflow' | 'hide'>('reflow');

  return (
    <Host style={{ flex: 1 }}>
      <Column modifiers={[fillMaxSize()]}>
        <Row verticalAlignment="center" modifiers={[padding(16, 0, 16, 0)]}>
          <Text>{`supportingPaneAdaptStrategy: ${strategy} `}</Text>
          <Switch
            value={strategy === 'hide'}
            onCheckedChange={(hide) => setStrategy(hide ? 'hide' : 'reflow')}
          />
        </Row>
        <SupportingPaneScaffold
          ref={setScaffold}
          supportingPaneAdaptStrategy={strategy}
          onScaffoldValueChange={setValue}
          onCurrentDestinationChange={(destination) => setTopic(destination.contentKey ?? null)}
          modifiers={[weight(1)]}>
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
        <SupportingPaneScaffold
          supportingPaneAdaptStrategy={strategy}
          initialDestinationHistory={[
            { pane: 'main' },
            { pane: 'supporting', contentKey: 'Weather' },
          ]}
          modifiers={[weight(1)]}>
          <SupportingPaneScaffold.MainPane>
            <Text modifiers={[padding(16, 8, 16, 8)]}>Seeded history: main pane</Text>
          </SupportingPaneScaffold.MainPane>
          <SupportingPaneScaffold.SupportingPane>
            <Text modifiers={[padding(16, 8, 16, 8)]}>Seeded history: Weather</Text>
          </SupportingPaneScaffold.SupportingPane>
        </SupportingPaneScaffold>
      </Column>
    </Host>
  );
}
