import { Link, usePathname, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Index() {
  const pathname = usePathname();

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Router Tester</Text>
        <Text testID="e2e-router-tester-home" style={styles.subtitle}>
          Current Path: {pathname}
        </Text>
        <CategoryLink href="/stack" text="Stack" />
        <CategoryLink href="/split-view" text="Split View" />
        <CategoryLink href="/list-detail" text="List Detail" />
        <CategoryLink href="/supporting-pane" text="Supporting Pane" />
        <CategoryLink href="/native-drawer" text="Native Drawer" />
        <CategoryLink href="/native-tabs" text="Native Tabs" />
        <CategoryLink href="/toolbar" text="Toolbar" />
        <CategoryLink href="/link-preview" text="Link Preview" />
        <CategoryLink href="/legacy" text="Legacy" />
      </ScrollView>
    </SafeAreaView>
  );
}

function CategoryLink({ href, text }: { href: Href; text: string }) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="button" style={styles.button}>
        <Text style={styles.buttonText}>{text}</Text>
      </Pressable>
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
    gap: 8,
  },
  title: {
    fontSize: 34,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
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
