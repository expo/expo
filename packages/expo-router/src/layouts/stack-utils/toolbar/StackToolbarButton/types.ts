import { SharedRef } from 'expo';
import type { ReactNode } from 'react';
import type { ColorValue, ImageSourcePropType, StyleProp, TextStyle } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import type { NativeStackHeaderItemButton } from '../../../../react-navigation/native-stack';
import type { ToolbarAxisBehavior } from '../../../../toolbar/axisBehavior';
import type { BasicTextStyle } from '../../../../utils/font';
import type { StackHeaderItemSharedProps } from '../shared';

export interface StackToolbarButtonProps {
  /**
   * Accessibility label spoken by screen readers (TalkBack/VoiceOver).
   *
   * @see [Android — Compose accessibility for graphic elements](https://developer.android.com/develop/ui/compose/accessibility/api-defaults#graphic-elements) and [Apple — Supporting VoiceOver in your app](https://developer.apple.com/documentation/uikit/supporting-voiceover-in-your-app#Update-your-apps-accessibility) for more information.
   *
   * @platform android
   * @platform ios
   */
  accessibilityLabel?: string;
  /**
   * @platform ios
   */
  accessibilityHint?: string;
  /**
   * Controls whether this item can move into the vertical bar that iOS 27.1 shows on iPhone Duo.
   * `automatic` lets the system decide from the item's content. `horizontalOnly` keeps the item in
   * the horizontal bar and hides it when no horizontal bar is present. `verticalPreferred` prefers
   * the vertical bar when both bars are present.
   *
   * On a bottom toolbar, `horizontalOnly` on one item keeps the whole toolbar horizontal.
   *
   * Android ignores this prop.
   *
   * @see [Apple documentation](https://developer.apple.com/documentation/uikit/uibarbuttonitem/axisbehavior-swift.property) for more information.
   *
   * @default 'automatic'
   * @platform ios 27.1+
   */
  axisBehavior?: ToolbarAxisBehavior;
  /**
   * There are two ways to specify the content of the button:
   *
   * @example
   * ```tsx
   * import { Stack } from 'expo-router';
   *
   * export default function Page() {
   *   return (
   *     <>
   *       <Stack.Toolbar placement="left">
   *         <Stack.Toolbar.Button icon="star.fill">As text passed as children</Stack.Toolbar.Button>
   *       </Stack.Toolbar>
   *       <ScreenContent />
   *     </>
   *   );
   * }
   * ```
   *
   * @example
   * ```tsx
   * import { Stack } from 'expo-router';
   *
   * export default function Page() {
   *   return (
   *     <>
   *       <Stack.Toolbar placement="left">
   *         <Stack.Toolbar.Button>
   *           <Stack.Toolbar.Icon sf="star.fill" />
   *           <Stack.Toolbar.Label>As components</Stack.Toolbar.Label>
   *           <Stack.Toolbar.Badge>3</Stack.Toolbar.Badge>
   *         </Stack.Toolbar.Button>
   *       </Stack.Toolbar>
   *       <ScreenContent />
   *     </>
   *   );
   * }
   * ```
   *
   * > **Note**: When icon is used, the label will not be shown and will be used for accessibility purposes only. On iOS, the bottom toolbar shows the badge only on iOS 27 and later.
   */
  children?: ReactNode;
  /**
   * @platform android
   * @platform ios
   */
  disabled?: boolean;
  /**
   * Whether the button should be hidden.
   *
   * @default false
   *
   * @platform android
   * @platform ios
   */
  hidden?: boolean;
  /**
   * Whether to hide the shared background.
   *
   * @platform iOS 26+
   */
  hidesSharedBackground?: boolean;
  /**
   * Icon to display in the button.
   *
   * On Android, only image source is supported.
   *
   * On iOS, it can be a string representing an SFSymbol, an image source or xcasset.
   *
   * > **Note**: When used in `placement="bottom"` on iOS, only string SFSymbols are supported. Use the `image` prop to provide custom images.
   *
   * @platform android
   * @platform ios
   */
  icon?: StackHeaderItemSharedProps['icon'];
  // TODO(@ubax): Add useImage support in a follow-up PR.
  /**
   * Image to display in the button.
   *
   * > **Note**: This prop is only supported in toolbar with `placement="bottom"`.
   *
   * @platform ios
   */
  image?: InstanceType<SharedRef<'image'>> | null;
  /**
   * Controls how image-based icons are rendered.
   *
   * - `'template'`: applies tint color to the icon
   * - `'original'`: preserves original icon colors (useful for multi-color icons)
   *
   * **Default behavior on iOS:**
   * - If `tintColor` is specified, defaults to `'template'`
   * - If no `tintColor`, defaults to `'original'`
   *
   * **On Android:** defaults to `'template'`.
   *
   * This prop only affects image-based icons (not SF Symbols).
   *
   * @see [Apple documentation](https://developer.apple.com/documentation/uikit/uiimage/renderingmode-swift.enum) for more information.
   *
   * @platform android
   * @platform ios
   */
  iconRenderingMode?: 'template' | 'original';
  onPress?: () => void;
  /**
   * Whether to separate the background of this item from other header items.
   *
   * @default false
   * @platform ios
   */
  separateBackground?: boolean;
  /**
   * Whether the button is in a selected state
   *
   * @see [Apple documentation](https://developer.apple.com/documentation/uikit/uibarbuttonitem/isselected) for more information
   *
   * @platform ios
   */
  selected?: boolean;
  /**
   * Style for the label of the header item.
   *
   * @platform android
   * @platform ios
   */
  style?: StyleProp<TextStyle>;
  /**
   * The tint color to apply to the button item.
   *
   * @see [Apple documentation](https://developer.apple.com/documentation/uikit/uibarbuttonitem/tintcolor) for more information.
   * @see [Android documentation](https://developer.android.com/develop/ui/compose/graphics/images/customize#tint-image) for more information.
   *
   * @platform android
   * @platform ios
   */
  tintColor?: StackHeaderItemSharedProps['tintColor'];
  /**
   * The color of the icon when `disabled` is `true`.
   * When not set, the icon uses the disabled color of the Material 3 icon button.
   * An icon with `iconRenderingMode` set to `'original'` keeps its own colors and ignores this prop.
   *
   * @platform android
   */
  disabledTintColor?: ColorValue;
  /**
   * @default 'plain'
   * @platform ios
   */
  variant?: StackHeaderItemSharedProps['variant'];
}

export interface NativeToolbarButtonProps {
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  hidden?: boolean;
  hidesSharedBackground?: boolean;
  icon?: SFSymbol;
  xcassetName?: string;
  image?: InstanceType<SharedRef<'image'>> | null;
  imageRenderingMode?: 'template' | 'original';
  onPress?: () => void;
  possibleTitles?: string[];
  selected?: boolean;
  separateBackground?: boolean;
  axisBehavior?: ToolbarAxisBehavior;
  style?: StyleProp<BasicTextStyle>;
  tintColor?: ColorValue;
  disabledTintColor?: ColorValue;
  variant?: 'plain' | 'done' | 'prominent';
  label?: string;
  /* @platform android */
  source?: ImageSourcePropType;
  /** Badge overlay on the icon. On iOS, the bottom toolbar shows the badge only on iOS 27 and later.
   * @platform android
   * @platform ios */
  badge?: NativeStackHeaderItemButton['badge'];
}
