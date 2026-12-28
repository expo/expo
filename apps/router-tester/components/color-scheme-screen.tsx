import { Link } from 'expo-router';
import { memo, useEffect, useState } from 'react';
import { Appearance, Button, StyleSheet, Text, useColorScheme, View } from 'react-native';

export function ColorSchemeScreen({ name }: { name: string }) {
  const [effectRuns, setEffectRuns] = useState(0);

  useEffect(() => {
    setEffectRuns((runs) => runs + 1);
  }, []);

  return (
    <View style={styles.container}>
      <ColorSchemeContent name={name} />
      <View style={styles.footer}>
        <Text testID={`e2e-${name}-effect-runs`} style={styles.effects}>
          Effect runs: {effectRuns}
        </Text>
        <Link href="/native-tabs/color-scheme/modal" asChild>
          <Button testID={`e2e-${name}-open-modal`} title="Open modal" />
        </Link>
      </View>
    </View>
  );
}

export const ColorSchemeContent = memo(function ColorSchemeContent({ name }: { name: string }) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  return (
    <View style={[styles.content, { backgroundColor: isDark ? '#151515' : '#faf8f5' }]}>
      <Text
        testID={`e2e-${name}-color-scheme`}
        style={[styles.text, { color: isDark ? '#fff' : '#000' }]}>
        {name}: {colorScheme}
      </Text>
      <Button
        testID={`e2e-${name}-toggle`}
        title="Toggle color scheme"
        onPress={() => Appearance.setColorScheme(isDark ? 'light' : 'dark')}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  text: {
    fontSize: 24,
    fontWeight: '700',
  },
  footer: {
    position: 'absolute',
    top: 120,
    alignSelf: 'center',
    alignItems: 'center',
  },
  effects: {
    color: '#888',
  },
});
