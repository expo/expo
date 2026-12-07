import { Link, useLocalSearchParams, usePathname } from 'expo-router';
import React from 'react';
import { View, Text, ScrollView } from 'react-native';

export default function ParamScreen() {
  const pathname = usePathname();
  const { param } = useLocalSearchParams();

  return (
    <ScrollView style={{ backgroundColor: '#84DCC6' }} contentInsetAdjustmentBehavior="automatic">
      <View style={{ padding: 16, gap: 16 }}>
        <View>
          <Text>Misc</Text>
          <Text>Current Path: {pathname}</Text>
          <Text>Param: {param}</Text>
        </View>
        <Link href="/legacy/link-preview/another-param">
          <Link.Trigger>Link.Preview: /another-param</Link.Trigger>
          <Link.Preview />
        </Link>
        <Link href="/legacy/link-preview/one-more-param">
          <Link.Trigger>Link.Preview: /one-more-param</Link.Trigger>
          <Link.Preview />
        </Link>
      </View>
    </ScrollView>
  );
}
