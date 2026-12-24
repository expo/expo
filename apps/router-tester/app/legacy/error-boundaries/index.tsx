import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

const examples = [
  ['Nested boundary', '/legacy/error-boundaries/nested'],
  ['Inherited nested boundary', '/legacy/error-boundaries/nested-without'],
  ['Navigator boundary', '/legacy/error-boundaries/navigator'],
  ['Route boundary', '/legacy/error-boundaries/route'],
] as const;

export default function ErrorBoundaryExamples() {
  const router = useRouter();

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic">
      <View style={{ gap: 16, padding: 24 }}>
        <Text>Production error boundary examples</Text>
        {examples.map(([label, href]) => (
          <Pressable
            key={href}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => router.push(href)}
            style={{ backgroundColor: '#0b6caf', padding: 16, borderRadius: 8 }}>
            <Text style={{ color: '#fff' }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
