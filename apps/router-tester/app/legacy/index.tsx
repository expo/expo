import { Link, Stack, usePathname, useRouter, type Href } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

const HomeIndex = () => {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    console.log(
      'globalThis.expo.router',
      globalThis.expo?.router?.currentPathname,
      globalThis.expo?.router?.currentParams
    );
  }, []);

  return (
    <ScrollView style={styles.container} contentInsetAdjustmentBehavior="automatic">
      <View style={styles.content}>
        <Stack.Screen options={{ headerShown: true, title: 'Legacy', headerLargeTitle: true }} />
        <Text style={styles.subtitle}>Current Path: {pathname}</Text>
        <CaseLink href="/" text="Feature catalog" />
        <Section title="Native navigation">
          <CaseLink href="/legacy/tabs" text="Native Tabs" />
          <CaseLink href="/legacy/tabs-form-sheet/home" text="Native Tabs Form Sheet" />
          <CaseLink href="/legacy/tabs-icon-modes" text="Native Tabs Icon Modes" />
          <CaseLink href="/legacy/link-preview" text="Link Preview" />
          <CaseLink href="/legacy/split-view" text="Split View" />
          <CaseLink href="/legacy/split-view-mail" text="Split View Mail" />
          <CaseLink href="/legacy/split-view-settings-app" text="Split View Settings" />
          <CaseLink href="/legacy/split-view-contacts" text="Split View Contacts" />
          <CaseLink href="/legacy/toolbar" text="Toolbar" />
          <CaseLink href="/legacy/header-items" text="Header Items" />
        </Section>
        <Section title="Composition">
          <CaseLink href="/legacy/composition-lifecycle" text="Composition Lifecycle" />
          <CaseLink href="/legacy/composition-conflicts" text="Composition Conflicts" />
          <CaseLink href="/legacy/composition-rerenders" text="Composition Rerenders" />
        </Section>
        <Section title="Modals">
          <CaseLink href="/legacy/modals" text="Modals" />
        </Section>
        <Section title="Linking + Behavior">
          <CaseLink href="/legacy/params" text="Params" />
          <CaseLink href="/legacy/suspense" text="Suspense" />
          <CaseLink href="/legacy/can-go-back" text="Can Go Back" />
        </Section>
        <Section title="JavaScript navigators">
          <CaseLink href="/legacy/js-stack" text="JS Stack" />
          <CaseLink href="/legacy/js-tabs" text="JS Tabs" />
          <CaseLink href="/legacy/custom-tabs" text="Custom Tabs" />
          <CaseLink href="/legacy/top-tabs" text="JS Top Tabs" />
        </Section>
        <Section title="Stack behavior">
          <CaseLink href="/legacy/experimental-stack" text="Experimental Stack" />
          <CaseLink href="/legacy/navigation-aware-activity" text="Navigation Aware Activity" />
          <CaseLink href="/legacy/required-screens" text="Required Screens Below" />
        </Section>
        <Section title="Drawers">
          <CaseLink href="/legacy/drawer" text="Drawer" />
          <CaseLink href="/legacy/drawer-open" text="Drawer (default open)" />
        </Section>
        <Section title="Errors">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Error boundaries"
            onPress={() => router.push('/legacy/error-boundaries')}
            style={styles.button}>
            <Text style={styles.buttonText}>Error boundaries</Text>
          </Pressable>
        </Section>
      </View>
    </ScrollView>
  );
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function CaseLink({ href, text }: { href: Href; text: string }) {
  return (
    <Link href={href} asChild>
      <Link.Trigger>
        <Pressable accessibilityRole="button" accessibilityLabel={text} style={styles.button}>
          <Text style={styles.buttonText}>{text}</Text>
        </Pressable>
      </Link.Trigger>
      <Link.Preview />
    </Link>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    padding: 20,
    paddingTop: 0,
    gap: 24,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  button: {
    backgroundColor: 'rgb(11, 103, 175)',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonText: {
    color: '#fff',
  },
});

export default HomeIndex;
