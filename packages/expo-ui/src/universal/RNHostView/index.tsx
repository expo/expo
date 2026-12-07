import StyleSheet from 'react-native-web/dist/exports/StyleSheet';
import View from 'react-native-web/dist/exports/View';

import { resolveMatchContents } from '../../utils/matchContents';
import { useUniversalLifecycle } from '../hooks';
import type { WebStyle } from '../webUtils';
import type { RNHostViewProps } from './types';

const styles = StyleSheet.create({
  fillWidth: { width: '100%' },
  fillHeight: { height: '100%' },
  fitWidth: { width: 'fit-content' },
  fitHeight: { height: 'fit-content' },
  hidden: { display: 'none' },
});

/**
 * Hosts React Native views inside Jetpack Compose or SwiftUI views.
 */
export function RNHostView({
  children,
  style,
  onAppear,
  onDisappear,
  hidden = false,
  testID,
  matchContents = false,
  onLayout,
}: RNHostViewProps) {
  useUniversalLifecycle(onAppear, onDisappear);
  const { horizontal, vertical } = resolveMatchContents(matchContents);

  return (
    <View
      testID={testID}
      // @ts-expect-error - react-native-web passes its own LayoutEvent, not LayoutChangeEvent
      onLayout={onLayout}
      style={[
        horizontal ? styles.fitWidth : styles.fillWidth,
        vertical ? styles.fitHeight : styles.fillHeight,
        style as WebStyle,
        hidden && styles.hidden,
      ]}>
      {children}
    </View>
  );
}

export * from './types';
