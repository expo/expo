import { router, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { getLinkedTestCases, getTestCaseHref, testCases } from '@/utils/test-cases';
import { useTheme } from '@/utils/theme';

export function TestCaseLinks({ href }: { href: Href }) {
  const theme = useTheme();
  const ids = getLinkedTestCases(href);
  if (!ids.length) return null;

  return (
    <View>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.text.default }]}>
        Repeatable test cases
      </Text>
      {ids.map((id) => (
        <Button
          key={id}
          title={testCases[id].title}
          onPress={() => router.push(getTestCaseHref(id))}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: '600', marginBottom: 12 },
});
