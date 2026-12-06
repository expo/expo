import type { ColorValue } from 'react-native';
import type {
  TabsScreenAppearanceAndroid,
  TabsScreenItemStateAppearanceAndroid,
} from 'react-native-screens';

import { Color } from '../color';
import type { NativeTabOptions } from './types';

/**
 * Material's default `itemRippleColor` for the navigation bar
 * (`m3_navigation_bar_ripple_color_selector`) is `colorOnSurface` at the pressed state layer
 * opacity of 10%. The ripple color is applied as one solid color, so the opacity is added here.
 */
function getDefaultRippleColor(): ColorValue {
  const onSurface = Color.android.dynamic.onSurface;
  return typeof onSurface === 'string' && /^#[0-9a-f]{6}$/i.test(onSurface)
    ? `${onSurface}1a`
    : onSurface;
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
