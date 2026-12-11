import { requireNativeView } from 'expo';
import { useMemo, type Ref } from 'react';
import {
  type ColorSchemeName,
  type ColorValue,
  type StyleProp,
  type ViewStyle,
  I18nManager,
  processColor,
  useColorScheme as useRNColorScheme,
} from 'react-native';

import { NativeTreeContext, useWarnIfNestedHost } from '../../NativeTreeContext';
import { TextInputHostProvider, useTextInputHostRef } from '../../keyboard';
import { resolveFitContents } from '../../utils/matchContents';
import { useMergeRefs } from '../../utils/useMergeRefs';
import {
  getMaterialColors,
  HostPaletteContext,
  type MaterialColors,
  type RgbaHex,
} from '../colors';
import { type PrimitiveBaseProps } from '../layout';

export interface HostProps extends PrimitiveBaseProps {
  /**
   * When true, the host view will update its size in the React Native view tree to match the content's layout from Jetpack Compose.
   * Can be only set once on mount.
   * @default false
   */
  matchContents?: boolean | { vertical?: boolean; horizontal?: boolean };

  /**
   * When true, the host takes the ideal size of its Jetpack Compose content on that axis, but not more than
   * the space that its React Native parent has free. When the space is smaller, the content lays out
   * in the smaller size, so a button label truncates or a text wraps. When the space grows again,
   * the host grows back to the ideal size.
   *
   * On each fit axis, the host sets `flexShrink: 1` and a `maxWidth` or `maxHeight` of `'100%'`. A
   * `style` value takes precedence. `fitContents` takes precedence over `matchContents` on the same
   * axis. Can be only set once on mount.
   * @default false
   */
  fitContents?: boolean | { vertical?: boolean; horizontal?: boolean };

  /**
   * Callback function that is triggered when the Jetpack Compose content completes its layout.
   * Provides the current dimensions of the content, which may change as the content updates.
   */
  onLayoutContent?: (event: { nativeEvent: { width: number; height: number } }) => void;

  /**
   * When true and no explicit size is provided, the host will use the viewport size as the proposed size for Compose layout.
   * This is particularly useful for views that need to fill their available space.
   * @default false
   */
  useViewportSizeMeasurement?: boolean;

  /**
   * The color scheme of the host view. `'light'` / `'dark'` force a specific
   * appearance; omitted follows the device setting. The palette itself
   * follows the device wallpaper on Android 12+ (Material You) or the static
   * Material 3 baseline otherwise — unless {@link seedColor} is set.
   */
  colorScheme?: ColorSchemeName;

  /**
   * Seed color used to generate a Material 3 palette (`SchemeTonalSpot`) for
   * this host. Combines with `colorScheme` (`'light'` / `'dark'` or omitted)
   * to produce a seeded palette that themes Compose children and is
   * available to descendants via `useMaterialColors()`.
   */
  seedColor?: ColorValue;

  /**
   * Contrast level of the palette that `seedColor` generates, from `-1` to `1`.
   * `0` is the standard contrast, `0.5` is medium contrast, and `1` is high contrast.
   * Negative values reduce the contrast. Values outside the range are clamped.
   * Has no effect without `seedColor`.
   * @default 0
   */
  contrastLevel?: number;

  /**
   * Material 3 color roles that replace the matching roles of the palette from
   * `colorScheme`, `seedColor`, and `contrastLevel`. Roles you omit keep their palette value.
   * The overrides theme Compose children and are returned by `useMaterialColors()`
   * in the same `#RRGGBBAA` form as the other roles.
   */
  colorOverrides?: Partial<MaterialColors>;

  /**
   * The layout direction for the content.
   * Defaults to the current locale direction from I18nManager.
   */
  layoutDirection?: 'leftToRight' | 'rightToLeft';

  /**
   * When `true`, the Compose content will not perform keyboard avoidance behaviour when keyboard is shown.
   * Can be only set once on mount.
   * @default false
   */
  ignoreSafeAreaKeyboardInsets?: boolean;

  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  /** @hidden */
  ref?: Ref<any>;
}

type NativeHostProps = Omit<HostProps, 'colorScheme'> & {
  matchContentsVertical?: boolean;
  matchContentsHorizontal?: boolean;
  fitContentsVertical?: boolean;
  fitContentsHorizontal?: boolean;
  colorScheme?: ColorSchemeName;
  seedColor?: ColorValue;
  ref?: Ref<any>;
};

const HostNativeView: React.ComponentType<NativeHostProps> = requireNativeView(
  'ExpoUI',
  'HostView'
);

export function Host(props: HostProps) {
  const {
    matchContents,
    fitContents,
    modifiers,
    onLayoutContent,
    layoutDirection,
    colorScheme,
    seedColor,
    contrastLevel,
    colorOverrides,
    ref,
    children,
    ...restProps
  } = props;
  const schemeString = colorScheme === 'light' || colorScheme === 'dark' ? colorScheme : undefined;

  const systemScheme = useRNColorScheme();
  const resolvedScheme = schemeString ?? (systemScheme === 'dark' ? 'dark' : 'light');
  // Key on the normalized values, not the object, so an inline `colorOverrides` object keeps
  // the palette from `useMaterialColors()` reference-stable across re-renders.
  const overridesKey = colorOverrides
    ? JSON.stringify(normalizeColorOverrides(colorOverrides))
    : null;
  const normalizedOverrides = useMemo<Partial<MaterialColors> | undefined>(
    () => (overridesKey ? JSON.parse(overridesKey) : undefined),
    [overridesKey]
  );
  const palette = useMemo(() => {
    const basePalette = getMaterialColors({ scheme: resolvedScheme, seedColor, contrastLevel });
    return normalizedOverrides ? { ...basePalette, ...normalizedOverrides } : basePalette;
  }, [resolvedScheme, seedColor, contrastLevel, normalizedOverrides]);
  const hostRef = useTextInputHostRef();
  const mergedRef = useMergeRefs(ref, hostRef);
  useWarnIfNestedHost('Jetpack Compose');
  const fit = resolveFitContents(fitContents);

  return (
    <HostPaletteContext.Provider value={palette}>
      <TextInputHostProvider hostRef={hostRef}>
        <HostNativeView
          {...restProps}
          style={fit.style ? [fit.style, restProps.style] : restProps.style}
          modifiers={modifiers}
          matchContentsVertical={
            typeof matchContents === 'object' ? matchContents.vertical : matchContents
          }
          matchContentsHorizontal={
            typeof matchContents === 'object' ? matchContents.horizontal : matchContents
          }
          fitContentsVertical={fit.vertical}
          fitContentsHorizontal={fit.horizontal}
          colorScheme={schemeString}
          seedColor={seedColor}
          contrastLevel={contrastLevel}
          colorOverrides={normalizedOverrides}
          onLayoutContent={onLayoutContent}
          layoutDirection={
            layoutDirection ?? (I18nManager.getConstants().isRTL ? 'rightToLeft' : 'leftToRight')
          }
          ref={mergedRef}>
          <NativeTreeContext.Provider value>{children}</NativeTreeContext.Provider>
        </HostNativeView>
      </TextInputHostProvider>
    </HostPaletteContext.Provider>
  );
}

function normalizeColorOverrides(overrides: Partial<MaterialColors>): Partial<MaterialColors> {
  const normalized: Partial<MaterialColors> = {};
  for (const [role, color] of Object.entries(overrides) as [keyof MaterialColors, RgbaHex][]) {
    const hex = color != null ? toRgbaHex(color) : null;
    if (hex) {
      normalized[role] = hex;
    }
  }
  return normalized;
}

// `processColor` returns `0xAARRGGBB`; the palette uses `#RRGGBBAA` like native `toTokenMap()`.
function toRgbaHex(color: RgbaHex): RgbaHex | null {
  const argb = processColor(color);
  if (typeof argb !== 'number') {
    return null;
  }
  const rgba = ((argb << 8) | (argb >>> 24)) >>> 0;
  return `#${rgba.toString(16).padStart(8, '0').toUpperCase()}`;
}
