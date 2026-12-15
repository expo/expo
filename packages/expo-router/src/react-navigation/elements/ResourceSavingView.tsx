import * as React from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

type Props = {
  visible: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

const FAR_FAR_AWAY = 30000; // this should be big enough to move the whole view out of its container

export function ResourceSavingView({ visible, children, style, ...rest }: Props) {
  if (process.env.EXPO_OS === 'web') {
    return (
      <View
        // @ts-expect-error: hidden exists on web, but not in React Native
        hidden={!visible}
        style={[
          { pointerEvents: visible ? 'auto' : 'none', display: visible ? 'flex' : 'none' },
          styles.container,
          style,
        ]}
        {...rest}>
        {children}
      </View>
    );
  }

  return (
    <View
      style={[
        // box-none doesn't seem to work properly on Android
        { pointerEvents: visible ? 'auto' : 'none' },
        styles.container,
        style,
      ]}>
      <View
        collapsable={false}
        removeClippedSubviews={
          // On iOS & macOS, set removeClippedSubviews to true only when not focused
          // This is a workaround for a bug where the clipped view never re-appears
          process.env.EXPO_OS === 'ios' || process.env.EXPO_OS === 'macos' ? !visible : true
        }
        style={[
          { pointerEvents: visible ? 'auto' : 'none' },
          visible ? styles.attached : styles.detached,
        ]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  attached: {
    flex: 1,
  },
  detached: {
    flex: 1,
    top: FAR_FAR_AWAY,
  },
});
