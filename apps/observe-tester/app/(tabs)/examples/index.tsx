import { ObserveInteractiveMarker } from 'expo-observe';
import { router } from 'expo-router';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { getTestCaseHref, testCases, testCatalog } from '@/utils/test-cases';
import { useTheme } from '@/utils/theme';

export default function TestsIndex() {
  const theme = useTheme();

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background.screen }]}
      contentContainerStyle={styles.content}>
      <ObserveInteractiveMarker />
      {testCatalog.map((section) => (
        <View key={section.title}>
          <Text accessibilityRole="header" style={[styles.heading, { color: theme.text.default }]}>
            {section.title}
          </Text>
          {section.entries.map((entry) => {
            const route = 'href' in entry;
            const href = route ? entry.href : getTestCaseHref(entry.caseId);
            const title = route ? entry.title : testCases[entry.caseId].title;
            return (
              <Button
                key={title}
                title={title}
                description={route ? entry.description : undefined}
                onPress={() => router.push(href)}
              />
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 20, fontWeight: '600', marginBottom: 12 },
  container: {
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: Platform.select({ ios: 30, android: 150 }),
  },
});
