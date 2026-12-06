import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';

import { MiniPlayer } from '../../../components/mini-player';

export default function Layout() {
  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <NativeTabs>
      {/* The E2E test reads this tab's name, so it has no badge or accessibility label. */}
      <NativeTabs.Trigger name="index" testID="e2e-tab-options">
        <NativeTabs.Trigger.Label>Options</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="slider.horizontal.3" md="tune" />
      </NativeTabs.Trigger>
      {/* No accessibility label: the E2E test checks that the hidden label names the tab. */}
      <NativeTabs.Trigger name="image-icon" testID="e2e-tab-image-icon">
        <NativeTabs.Trigger.Label hidden>Expo logo</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={{
            default: require('@/assets/expo-logo.png'),
            selected: require('@/assets/expo-transparent.png'),
          }}
          renderingMode="original"
        />
        <NativeTabs.Trigger.Badge>3</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="hidden" testID="e2e-tab-hidden" hidden>
        <NativeTabs.Trigger.Label>Hidden</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.BottomAccessory>
        <MiniPlayer isPlaying={isPlaying} setIsPlaying={setIsPlaying} />
      </NativeTabs.BottomAccessory>
    </NativeTabs>
  );
}
