import { useMemo } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import StyleSheet from 'react-native-web/dist/exports/StyleSheet';
import View from 'react-native-web/dist/exports/View';

import { resolveFitContents, resolveMatchContents } from '../../utils/matchContents';
import { generatePrimaryColorScale, globalCss, type WebStyle } from '../webUtils';
import type { UniversalHostProps } from './types';

const styles = StyleSheet.create({
  fitWidth: { width: 'fit-content' },
  fitHeight: { height: 'fit-content' },
  matchViewport: {
    height: '100dvh',
    width: '100dvw',
  },
  safeArea: {
    paddingLeft: 'max(env(safe-area-inset-left, 0px), env(keyboard-inset-left, 0px))',
    paddingRight: 'max(env(safe-area-inset-right, 0px), env(keyboard-inset-right, 0px))',
    paddingTop: 'max(env(safe-area-inset-top, 0px), env(keyboard-inset-top, 0px))',
    paddingBottom: 'max(env(safe-area-inset-bottom, 0px), env(keyboard-inset-bottom, 0px))',
  },
  safeAreaWithoutKeyboard: {
    paddingLeft: 'env(safe-area-inset-left, 0px)',
    paddingRight: 'env(safe-area-inset-right, 0px)',
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
  },
});

/**
 * A bridging container that hosts SwiftUI views on iOS and Jetpack Compose views on Android.
 * On platforms without a native UI-toolkit binding (web, RN fallback), renders a plain `View`.
 */
export function Host({
  children,
  colorScheme,
  seedColor,
  ignoreSafeArea,
  layoutDirection,
  matchContents = false,
  fitContents = false,
  onLayout,
  onLayoutContent,
  style,
  useViewportSizeMeasurement = false,
  ...rest
}: UniversalHostProps) {
  const dataSet =
    colorScheme === 'light' || colorScheme === 'dark' ? { theme: colorScheme } : undefined;
  const primaryColorScale = useMemo(() => generatePrimaryColorScale(seedColor), [seedColor]);

  const dir =
    layoutDirection === 'leftToRight'
      ? 'ltr'
      : layoutDirection === 'rightToLeft'
        ? 'rtl'
        : undefined;

  const { horizontal, vertical } = resolveMatchContents(matchContents);
  const fit = resolveFitContents(fitContents);

  return (
    <>
      <style href="expo-ui-host" precedence="expo-ui">
        {globalCss}
      </style>

      <View
        dataSet={dataSet}
        dir={dir}
        // @ts-expect-error - react-native-web passes its own LayoutEvent, not LayoutChangeEvent
        onLayout={(event: LayoutChangeEvent) => {
          onLayout?.(event);

          onLayoutContent?.({
            nativeEvent: {
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            },
          });
        }}
        style={[
          primaryColorScale,
          ignoreSafeArea !== 'all' &&
            (ignoreSafeArea === 'keyboard' ? styles.safeAreaWithoutKeyboard : styles.safeArea),
          (horizontal || fit.horizontal) && styles.fitWidth,
          (vertical || fit.vertical) && styles.fitHeight,
          !horizontal &&
            !vertical &&
            !fit.horizontal &&
            !fit.vertical &&
            useViewportSizeMeasurement &&
            styles.matchViewport,
          fit.style as WebStyle,
          style as WebStyle,
        ]}
        {...rest}>
        {children}
      </View>
    </>
  );
}

export type { UniversalHostProps } from './types';
