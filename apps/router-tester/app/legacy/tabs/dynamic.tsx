import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { TabBarHiddenToggle } from '../../../components/tab-bar-hidden-context';

const iconNames =
  process.env.EXPO_OS === 'ios'
    ? (['safari', '0.square', 'hockey.puck', 'hourglass', 'house.and.flag'] as SFSymbol[])
    : process.env.EXPO_OS === 'android'
      ? ['ic_search', 'sym_action_email', 'sym_action_chat', 'sym_call_missed']
      : [];

export default function Dynamic() {
  const [badgeValue, setBadgeValue] = useState('9+');
  const [labelValue, setLabelValue] = useState('Tab 2');
  const [iconName, setIconName] = useState(iconNames[0] ?? '');

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#aff',
        gap: 16,
      }}>
      <NativeTabs.Trigger disableTransparentOnScrollEdge>
        <NativeTabs.Trigger.Label>{labelValue}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge>{badgeValue}</NativeTabs.Trigger.Badge>
        <NativeTabs.Trigger.Icon sf={iconName as SFSymbol} drawable={iconName} />
      </NativeTabs.Trigger>
      <TabBarHiddenToggle />
      <Text style={{ fontSize: 24, fontWeight: 600 }}>Label</Text>
      <TextInput
        testID="label-input"
        value={labelValue}
        onChangeText={setLabelValue}
        style={{
          borderWidth: 1,
          borderColor: '#000',
          borderRadius: 4,
          padding: 8,
          width: 100,
          textAlign: 'center',
        }}
      />
      <Text style={{ fontSize: 24, fontWeight: 600, marginTop: 8 }}>Badge</Text>
      <TextInput
        testID="badge-input"
        value={badgeValue}
        onChangeText={setBadgeValue}
        style={{
          borderWidth: 1,
          borderColor: '#000',
          borderRadius: 4,
          padding: 8,
          width: 100,
          textAlign: 'center',
        }}
      />
      <Text style={{ fontSize: 24, fontWeight: 600, marginTop: 8 }}>Icon</Text>
      <View>
        {iconNames.map((name) => (
          <Button
            key={name}
            disabled={name === iconName}
            title={name}
            onPress={() => setIconName(name)}
          />
        ))}
      </View>
    </SafeAreaView>
  );
}
