import {
  Button,
  Column,
  Host,
  LazyColumn,
  ListDetailPaneScaffold,
  type ListDetailPaneScaffoldRef,
  ListItem,
  NavigableListDetailPaneScaffold,
  Row,
  Switch,
  Text,
  type ThreePaneScaffoldValue,
} from '@expo/ui/jetpack-compose';
import { clickable, fillMaxSize, padding } from '@expo/ui/jetpack-compose/modifiers';
import * as React from 'react';
import { useState } from 'react';

const ITEMS = Array.from({ length: 20 }, (_, index) => `Item ${index + 1}`);

export default function ListDetailPaneScaffoldScreen() {
  const [navigable, setNavigable] = useState(true);
  const [scaffold, setScaffold] = useState<ListDetailPaneScaffoldRef | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [value, setValue] = useState<ThreePaneScaffoldValue | null>(null);
  const Scaffold = navigable ? NavigableListDetailPaneScaffold : ListDetailPaneScaffold;

  return (
    <Host style={{ flex: 1 }}>
      <Scaffold
        key={String(navigable)}
        ref={setScaffold}
        onScaffoldValueChange={setValue}
        onCurrentDestinationChange={(destination) => setSelected(destination.contentKey ?? null)}>
        <Scaffold.ListPane>
          <Column modifiers={[fillMaxSize()]}>
            <Row verticalAlignment="center" modifiers={[padding(16, 8, 16, 8)]}>
              <Text>Navigable (system Back) </Text>
              <Switch value={navigable} onCheckedChange={setNavigable} />
            </Row>
            <Text modifiers={[padding(16, 0, 16, 8)]}>
              {`list: ${value?.list ?? '-'}, detail: ${value?.detail ?? '-'}`}
            </Text>
            <LazyColumn modifiers={[fillMaxSize()]}>
              {ITEMS.map((item) => (
                <ListItem
                  key={item}
                  modifiers={[
                    clickable(() => {
                      setSelected(item);
                      scaffold?.navigateTo('detail', item);
                    }),
                  ]}>
                  <ListItem.HeadlineContent>
                    <Text>{item === selected ? `${item} (selected)` : item}</Text>
                  </ListItem.HeadlineContent>
                </ListItem>
              ))}
            </LazyColumn>
          </Column>
        </Scaffold.ListPane>
        <Scaffold.DetailPane>
          <Column modifiers={[fillMaxSize(), padding(16, 16, 16, 16)]}>
            <Text style={{ typography: 'headlineMedium' }}>{selected ?? 'Select an item'}</Text>
            <Button onClick={() => scaffold?.navigateBack()}>
              <Text>navigateBack()</Text>
            </Button>
          </Column>
        </Scaffold.DetailPane>
      </Scaffold>
    </Host>
  );
}
