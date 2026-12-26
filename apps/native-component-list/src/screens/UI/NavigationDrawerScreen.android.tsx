import {
  Button,
  Column,
  DismissibleDrawerSheet,
  DismissibleNavigationDrawer,
  type DrawerValue,
  Host,
  Icon,
  ModalDrawerSheet,
  ModalNavigationDrawer,
  type NavigationDrawerRef,
  NavigationDrawerItem,
  PermanentDrawerSheet,
  PermanentNavigationDrawer,
  Row,
  Switch,
  Text,
} from '@expo/ui/jetpack-compose';
import { fillMaxSize, padding, width } from '@expo/ui/jetpack-compose/modifiers';
import { useFocusEffect } from 'expo-router';
import * as React from 'react';
import { useCallback, useState } from 'react';
import { BackHandler } from 'react-native';

const mailIcon = require('../../../assets/icons/ui/mail.xml');
const personIcon = require('../../../assets/icons/ui/person.xml');
const wifiIcon = require('../../../assets/icons/ui/wifi.xml');

const destinations = [
  { key: 'Inbox', icon: mailIcon, badge: '24' },
  // The badge uses the label color.
  { key: 'Profile', icon: personIcon, badge: '3', colors: { unselectedTextColor: '#B3261E' } },
  {
    key: 'Network',
    icon: wifiIcon,
    badge: 'New',
    colors: { unselectedTextColor: '#B3261E', unselectedBadgeColor: '#0B57D0' },
  },
];

const { start, top, end, bottom } = NavigationDrawerItem.ItemPadding;

const drawerTypes = ['modal', 'dismissible', 'permanent'] as const;

export default function NavigationDrawerScreen() {
  const [type, setType] = useState<(typeof drawerTypes)[number]>('modal');
  const [gesturesEnabled, setGesturesEnabled] = useState(true);
  const [drawerValue, setDrawerValue] = useState<DrawerValue>('closed');
  const [drawer, setDrawer] = useState<NavigationDrawerRef | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [selected, setSelected] = useState('Inbox');

  const log = (entry: string) => setEvents((previous) => [entry, ...previous].slice(0, 4));

  useFocusEffect(
    useCallback(() => {
      if (!drawer || drawerValue !== 'open') {
        return;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        drawer.close();
        return true;
      });
      return () => subscription.remove();
    }, [drawer, drawerValue])
  );

  const onCurrentValueChange = (value: DrawerValue) => {
    setDrawerValue(value);
    log(`onCurrentValueChange: ${value}`);
  };

  const items = destinations.map((destination) => (
    <NavigationDrawerItem
      key={destination.key}
      selected={selected === destination.key}
      onClick={() => {
        setSelected(destination.key);
        drawer?.close();
      }}
      colors={destination.colors}
      modifiers={[padding(start, top, end, bottom)]}>
      <NavigationDrawerItem.Icon>
        <Icon source={destination.icon} size={24} />
      </NavigationDrawerItem.Icon>
      <NavigationDrawerItem.Label>
        <Text>{destination.key}</Text>
      </NavigationDrawerItem.Label>
      {destination.badge && (
        <NavigationDrawerItem.Badge>
          <Text>{destination.badge}</Text>
        </NavigationDrawerItem.Badge>
      )}
    </NavigationDrawerItem>
  ));
  const header = (
    <Text style={{ typography: 'titleSmall' }} modifiers={[padding(28, 16, 28, 16)]}>
      Expo UI
    </Text>
  );

  const content = (
    <Column modifiers={[fillMaxSize(), padding(16, 8, 16, 8)]}>
      <Text style={{ typography: 'headlineMedium' }}>{selected}</Text>
      <Row verticalAlignment="center">
        {drawerTypes.map((drawerType) => (
          <Button
            key={drawerType}
            onClick={() => {
              if (drawerType !== type) {
                setDrawerValue('closed');
                setType(drawerType);
              }
            }}>
            <Text>{drawerType === type ? `[${drawerType}]` : drawerType}</Text>
          </Button>
        ))}
      </Row>
      {type !== 'permanent' && (
        <>
          <Row verticalAlignment="center">
            <Text>gesturesEnabled </Text>
            <Switch value={gesturesEnabled} onCheckedChange={setGesturesEnabled} />
          </Row>
          <Row verticalAlignment="center">
            <Button onClick={() => drawer?.open()}>
              <Text>open()</Text>
            </Button>
            <Button onClick={() => drawer?.close()}>
              <Text>close()</Text>
            </Button>
          </Row>
        </>
      )}
      {events.map((event, index) => (
        <Text key={index}>{event}</Text>
      ))}
    </Column>
  );

  return (
    <Host style={{ flex: 1 }}>
      {type === 'modal' && (
        <ModalNavigationDrawer
          ref={setDrawer}
          gesturesEnabled={gesturesEnabled}
          onCurrentValueChange={onCurrentValueChange}>
          <ModalNavigationDrawer.DrawerContent>
            <ModalDrawerSheet>
              {header}
              {items}
            </ModalDrawerSheet>
          </ModalNavigationDrawer.DrawerContent>
          <ModalNavigationDrawer.Content>{content}</ModalNavigationDrawer.Content>
        </ModalNavigationDrawer>
      )}
      {type === 'dismissible' && (
        <DismissibleNavigationDrawer
          ref={setDrawer}
          gesturesEnabled={gesturesEnabled}
          onCurrentValueChange={onCurrentValueChange}>
          <DismissibleNavigationDrawer.DrawerContent>
            <DismissibleDrawerSheet modifiers={[width(280)]}>
              {header}
              {items}
            </DismissibleDrawerSheet>
          </DismissibleNavigationDrawer.DrawerContent>
          <DismissibleNavigationDrawer.Content>{content}</DismissibleNavigationDrawer.Content>
        </DismissibleNavigationDrawer>
      )}
      {type === 'permanent' && (
        <PermanentNavigationDrawer>
          <PermanentNavigationDrawer.DrawerContent>
            <PermanentDrawerSheet modifiers={[width(240)]}>
              {header}
              {items}
            </PermanentDrawerSheet>
          </PermanentNavigationDrawer.DrawerContent>
          <PermanentNavigationDrawer.Content>{content}</PermanentNavigationDrawer.Content>
        </PermanentNavigationDrawer>
      )}
    </Host>
  );
}
