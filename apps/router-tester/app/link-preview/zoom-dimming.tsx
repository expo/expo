import { Link, Stack, type AppleZoomDimmingVisualEffect } from 'expo-router';
import React from 'react';
import { type ColorValue, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

interface DimmingCase {
  title: string;
  subtitle: string;
  backgroundColor: string;
  dimmingVisualEffect?: AppleZoomDimmingVisualEffect;
  dimmingColor?: ColorValue;
}

const DIMMING_CASES: DimmingCase[] = [
  {
    title: 'Default (UIKit)',
    subtitle: 'No dimmingVisualEffect or dimmingColor',
    backgroundColor: '#1F2937',
  },
  {
    title: 'Blur: systemThinMaterial',
    subtitle: 'Adaptive thin blur backdrop (light & dark)',
    backgroundColor: '#0B67AF',
    dimmingVisualEffect: 'systemThinMaterial',
  },
  {
    title: 'Blur: systemUltraThinMaterial',
    subtitle: 'Adaptive ultra-thin blur backdrop',
    backgroundColor: '#0F766E',
    dimmingVisualEffect: 'systemUltraThinMaterial',
  },
  {
    title: 'Blur + dimmingColor',
    subtitle: 'systemMaterial + rgba(11, 103, 175, 0.35)',
    backgroundColor: '#7C3AED',
    dimmingVisualEffect: 'systemMaterial',
    dimmingColor: 'rgba(11, 103, 175, 0.35)',
  },
  {
    title: 'dimmingColor only',
    subtitle: 'rgba(0, 0, 0, 0.5) without blur',
    backgroundColor: '#B45309',
    dimmingColor: 'rgba(0, 0, 0, 0.5)',
  },
];

export default function ZoomDimmingScreen() {
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}>
      <Stack.Screen options={{ title: 'Zoom Dimming' }} />
      <Text style={styles.heading}>AppleZoom Dimming Backdrop</Text>
      <Text style={styles.caption}>
        Tap any card to open with iOS 18+ zoom transition, then pull down from the top to inspect
        the backdrop dimming/blur effect.
      </Text>

      <View style={styles.list}>
        {DIMMING_CASES.map((item) => (
          <Link asChild href="/link-preview/details" key={item.title}>
            <Pressable style={styles.pressable}>
              <Link.AppleZoom
                dimmingColor={item.dimmingColor}
                dimmingVisualEffect={item.dimmingVisualEffect}>
                <View
                  style={StyleSheet.flatten([
                    styles.card,
                    { backgroundColor: item.backgroundColor },
                  ])}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardSubtitle}>{item.subtitle}</Text>
                </View>
              </Link.AppleZoom>
            </Pressable>
          </Link>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    padding: 20,
    gap: 12,
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
  },
  caption: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4B5563',
    marginBottom: 8,
  },
  list: {
    gap: 14,
  },
  pressable: {
    width: '100%',
  },
  card: {
    width: '100%',
    minHeight: 96,
    borderRadius: 18,
    padding: 18,
    justifyContent: 'center',
    gap: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.85)',
  },
});
