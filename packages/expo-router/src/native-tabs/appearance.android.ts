import type { ColorValue } from 'react-native';
import type {
  TabsScreenAppearanceAndroid,
  TabsScreenItemStateAppearanceAndroid,
} from 'react-native-screens';

import { Color } from '../color';
import type { NativeTabOptions } from './types';

// Material's default navigation bar ripple: `colorOnSurface` at the pressed opacity.
// Default set by the M3 style:
// https://github.com/material-components/material-components-android/blob/2dd36cdd89691898e72f118cf2fd6bc430f606b7/lib/java/com/google/android/material/bottomnavigation/res/values/styles.xml#L62
// Pressed state for selected and unselected tabs:
// https://github.com/material-components/material-components-android/blob/2dd36cdd89691898e72f118cf2fd6bc430f606b7/lib/java/com/google/android/material/bottomnavigation/res/color/m3_navigation_bar_ripple_color_selector.xml#L20-L33
function getDefaultRippleColor(): ColorValue {
  const onSurface = Color.android.dynamic.onSurface;
  // The native module returns `#rrggbb` or `null`. `1a` is the 10% pressed opacity.
  // https://github.com/material-components/material-components-android/blob/2dd36cdd89691898e72f118cf2fd6bc430f606b7/lib/java/com/google/android/material/resources/res/values/tokens.xml#L24
  return typeof onSurface === 'string' ? `${onSurface}1a` : onSurface;
}

export function createAndroidScreenAppearance(
  options: NativeTabOptions
): TabsScreenAppearanceAndroid {
  const labelStyle = options.labelStyle;
  const selectedLabelStyle = options.selectedLabelStyle;
  const tintColor = options.tintColor;

  const normal: TabsScreenItemStateAppearanceAndroid = {
    tabBarItemTitleFontColor: labelStyle?.color ?? Color.android.dynamic.onSurfaceVariant,
    tabBarItemIconColor: options.iconColor ?? Color.android.dynamic.onSurfaceVariant,
  };
  const selected: TabsScreenItemStateAppearanceAndroid = {
    tabBarItemTitleFontColor:
      selectedLabelStyle?.color ??
      labelStyle?.color ??
      tintColor ??
      Color.android.dynamic.onSurface,
    tabBarItemIconColor:
      options.selectedIconColor ??
      options.iconColor ??
      tintColor ??
      Color.android.dynamic.onSecondaryContainer,
  };

  return {
    tabBarBackgroundColor: options.backgroundColor ?? Color.android.dynamic.surfaceContainer,
    tabBarItemRippleColor: options.rippleColor ?? getDefaultRippleColor(),
    tabBarItemLabelVisibilityMode: options.labelVisibilityMode,
    tabBarItemActiveIndicatorColor:
      options.indicatorColor ?? Color.android.dynamic.secondaryContainer,
    tabBarItemActiveIndicatorEnabled: !options.disableIndicator,
    tabBarItemTitleFontFamily: labelStyle?.fontFamily,
    tabBarItemTitleSmallLabelFontSize: labelStyle?.fontSize,
    tabBarItemTitleLargeLabelFontSize: selectedLabelStyle?.fontSize ?? labelStyle?.fontSize,
    tabBarItemTitleFontWeight: labelStyle?.fontWeight,
    tabBarItemTitleFontStyle: labelStyle?.fontStyle,
    tabBarItemBadgeBackgroundColor: options.badgeBackgroundColor,
    tabBarItemBadgeTextColor: options.badgeTextColor,
    normal,
    selected,
  };
}
