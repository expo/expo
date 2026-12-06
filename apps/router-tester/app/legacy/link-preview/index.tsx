import { Link, usePathname, type Href } from 'expo-router';
import React from 'react';
import { Text, Pressable, ScrollView, View } from 'react-native';

const HomeIndex = () => {
  const pathname = usePathname();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#fff' }}
      contentInsetAdjustmentBehavior="automatic">
      <View style={{ alignItems: 'center', gap: 16 }}>
        <View>
          <Text>Home - Index</Text>
          <Text>Current Path: {pathname}</Text>
        </View>
        <CaseLink href="/legacy/link-preview/js-only" text="JS Only" />
        <CaseLink href="/legacy/link-preview/js-only/tabs" text="JS Only Tabs" />
        <CaseLink href="/legacy/link-preview/modals" text="Modals" />
        <CaseLink href="/legacy/link-preview/misc" text="Misc" />
        <CaseLink href="/legacy/link-preview/menu" text="Menu" />
        <CaseLink href="/legacy/link-preview/corner-radius" text="Corner radius" />
        <CaseLink href="/legacy/link-preview/nested" text="Nested" />
        <CaseLink href="/legacy/link-preview/performance" text="Performance" />
        <CaseLink href="/legacy/link-preview/param" text="Param" />
        <CaseLink href="/legacy/link-preview/reanimated" text="Reanimated" />
      </View>
    </ScrollView>
  );
};

function CaseLink({ href, text }: { href: Href; text: string }) {
  return (
    <Link href={href} asChild>
      <Pressable style={{ backgroundColor: 'rgb(11, 103, 175)', padding: 16, borderRadius: 8 }}>
        <Text style={{ color: '#fff' }}>{text}</Text>
      </Pressable>
    </Link>
  );
}

export default HomeIndex;
