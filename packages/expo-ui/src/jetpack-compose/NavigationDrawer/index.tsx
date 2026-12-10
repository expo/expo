import { requireNativeView } from 'expo';
import type { ComponentType, ReactNode, Ref } from 'react';
import type { ColorValue } from 'react-native';

import { type ModifierConfig, type ViewEvent } from '../../types';
import type { PaddingValuesRecord } from '../Carousel';
import { ExpoUIModule } from '../ExpoUIModule';
import { parseJSXShape, type ShapeJSXElement, type ShapeRecordProps } from '../Shape';
import { Slot } from '../SlotView';
import { createViewModifierEventListener } from '../modifiers/utils';

/**
 * Whether the drawer is open. Mirrors Compose's `DrawerValue`.
 */
export type DrawerValue = 'open' | 'closed';

export type NavigationDrawerRef = {
  /**
   * Opens the drawer with an animation. Mirrors Compose's `DrawerState.open`.
   * The promise is fulfilled after the animation ends, or when a swipe, another call, or an
   * unmount interrupts it.
   */
  open: () => Promise<void>;
  /**
   * Closes the drawer with an animation. Mirrors Compose's `DrawerState.close`.
   * The promise is fulfilled after the animation ends, or when a swipe, another call, or an
   * unmount interrupts it.
   */
  close: () => Promise<void>;
};

export type PermanentNavigationDrawerProps = {
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
  /**
   * `DrawerContent` and `Content` slots.
   */
  children: ReactNode;
};

export type DismissibleNavigationDrawerProps = PermanentNavigationDrawerProps & {
  /**
   * Opens and closes the drawer imperatively.
   */
  ref?: Ref<NavigationDrawerRef>;
  /**
   * Whether the drawer is open when the component mounts. Later changes have no effect.
   * Use the ref to open or close the drawer.
   * Mirrors the `initialValue` parameter of `rememberDrawerState`.
   * @default 'closed'
   */
  initialValue?: DrawerValue;
  /**
   * Whether the user can open and close the drawer with a swipe.
   * The ref methods and the system Back gesture still work when this is `false`.
   * @default true
   */
  gesturesEnabled?: boolean;
  /**
   * Called each time the drawer settles in a new state, for example after a swipe, a call to the
   * ref, or the system Back gesture. It is not called on mount. Mirrors Compose's
   * `DrawerState.currentValue`.
   */
  onCurrentValueChange?: (value: DrawerValue) => void;
};

export type ModalNavigationDrawerProps = DismissibleNavigationDrawerProps & {
  /**
   * The color of the scrim that covers the content while the drawer is open.
   * @default DrawerDefaults.scrimColor
   */
  scrimColor?: ColorValue;
};

export type DrawerSheetProps = {
  /**
   * The shape of the sheet.
   * @default DrawerDefaults.shape for ModalDrawerSheet, a rectangle for the other sheets
   */
  drawerShape?: ShapeJSXElement;
  /**
   * The background color of the sheet.
   * @default DrawerDefaults.modalContainerColor for ModalDrawerSheet,
   * DrawerDefaults.standardContainerColor for the other sheets
   */
  drawerContainerColor?: ColorValue;
  /**
   * The preferred color of the content inside the sheet.
   * @default contentColorFor(drawerContainerColor)
   */
  drawerContentColor?: ColorValue;
  /**
   * The tonal elevation of the sheet in dp.
   * @default DrawerDefaults.ModalDrawerElevation, DrawerDefaults.DismissibleDrawerElevation, or
   * DrawerDefaults.PermanentDrawerElevation, depending on the sheet type
   */
  drawerTonalElevation?: number;
  /**
   * Insets in dp that the sheet adds around its content. Missing sides are `0`.
   * @default DrawerDefaults.windowInsets
   */
  windowInsets?: PaddingValuesRecord;
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
  /**
   * The content of the sheet, laid out in a column. Usually `NavigationDrawerItem` components.
   */
  children?: ReactNode;
};

/**
 * Colors of a `NavigationDrawerItem` in each state. Mirrors Compose's `NavigationDrawerItemColors`.
 */
export type NavigationDrawerItemColors = {
  selectedContainerColor?: ColorValue;
  unselectedContainerColor?: ColorValue;
  selectedIconColor?: ColorValue;
  unselectedIconColor?: ColorValue;
  selectedTextColor?: ColorValue;
  unselectedTextColor?: ColorValue;
  selectedBadgeColor?: ColorValue;
  unselectedBadgeColor?: ColorValue;
};

export type NavigationDrawerItemProps = {
  /**
   * Whether the item is selected.
   */
  selected: boolean;
  /**
   * Called when the user presses the item.
   */
  onClick?: () => void;
  /**
   * The shape of the item and of its selection indicator.
   * @default CircleShape
   */
  shape?: ShapeJSXElement;
  /**
   * Colors of the item. A color that is not set uses the Material 3 default.
   * A badge color that is not set uses the label color.
   */
  colors?: NavigationDrawerItemColors;
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
  /**
   * `Label`, `Icon`, and `Badge` slots.
   */
  children?: ReactNode;
};

type DrawerType = 'modal' | 'dismissible' | 'permanent';

type NativeNavigationDrawerProps = Omit<ModalNavigationDrawerProps, 'onCurrentValueChange'> &
  ViewEvent<'onCurrentValueChange', { value: DrawerValue }> & { type: DrawerType };

const NavigationDrawerNativeView: ComponentType<NativeNavigationDrawerProps> = requireNativeView(
  'ExpoUI',
  'NavigationDrawerView'
);

type NativeDrawerSheetProps = Omit<DrawerSheetProps, 'drawerShape'> & {
  type: DrawerType;
  drawerShape?: ShapeRecordProps;
};

const DrawerSheetNativeView: ComponentType<NativeDrawerSheetProps> = requireNativeView(
  'ExpoUI',
  'DrawerSheetView'
);

type NativeNavigationDrawerItemProps = Omit<NavigationDrawerItemProps, 'onClick' | 'shape'> &
  ViewEvent<'onButtonPressed', void> & { shape?: ShapeRecordProps };

const NavigationDrawerItemNativeView: ComponentType<NativeNavigationDrawerItemProps> =
  requireNativeView('ExpoUI', 'NavigationDrawerItemView');

function NativeNavigationDrawer({
  modifiers,
  onCurrentValueChange,
  ...restProps
}: ModalNavigationDrawerProps & { type: DrawerType }) {
  return (
    <NavigationDrawerNativeView
      {...restProps}
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      onCurrentValueChange={
        onCurrentValueChange
          ? ({ nativeEvent }) => onCurrentValueChange(nativeEvent.value)
          : undefined
      }
    />
  );
}

function NativeDrawerSheet({
  modifiers,
  drawerShape,
  ...restProps
}: DrawerSheetProps & { type: DrawerType }) {
  return (
    <DrawerSheetNativeView
      {...restProps}
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      drawerShape={parseJSXShape(drawerShape)}
    />
  );
}

/**
 * The content of the drawer. Usually a drawer sheet of the same type as the drawer.
 */
function DrawerContent(props: { children: ReactNode }) {
  return <Slot slotName="drawerContent">{props.children}</Slot>;
}

/**
 * The main content, next to or under the drawer.
 */
function Content(props: { children: ReactNode }) {
  return <Slot slotName="content">{props.children}</Slot>;
}

/**
 * A navigation drawer that opens over the content and covers the content with a scrim.
 * Matches Compose's `ModalNavigationDrawer`.
 *
 * The system Back gesture can close an open drawer. On Android 13 and later, the drawer gets
 * Back before React Native's `BackHandler` when `android.predictiveBackGestureEnabled` is `true`
 * in the app config. Otherwise, `BackHandler` listeners get Back first. Back has no predictive
 * back animation.
 *
 * @experimental
 * @platform android
 */
export function ModalNavigationDrawer(props: ModalNavigationDrawerProps) {
  return <NativeNavigationDrawer {...props} type="modal" />;
}

ModalNavigationDrawer.DrawerContent = DrawerContent;
ModalNavigationDrawer.Content = Content;

/**
 * A navigation drawer that pushes the content aside when it opens. It has no scrim.
 * Matches Compose's `DismissibleNavigationDrawer`.
 *
 * The system Back gesture closes it as for `ModalNavigationDrawer`.
 *
 * @experimental
 * @platform android
 */
export function DismissibleNavigationDrawer(props: DismissibleNavigationDrawerProps) {
  return <NativeNavigationDrawer {...props} type="dismissible" />;
}

DismissibleNavigationDrawer.DrawerContent = DrawerContent;
DismissibleNavigationDrawer.Content = Content;

/**
 * A navigation drawer that is always visible next to the content. It has no open or closed state.
 * Matches Compose's `PermanentNavigationDrawer`.
 *
 * @experimental
 * @platform android
 */
export function PermanentNavigationDrawer(props: PermanentNavigationDrawerProps) {
  return <NativeNavigationDrawer {...props} type="permanent" />;
}

PermanentNavigationDrawer.DrawerContent = DrawerContent;
PermanentNavigationDrawer.Content = Content;

/**
 * The surface of a `ModalNavigationDrawer`. Matches Compose's `ModalDrawerSheet`.
 *
 * @experimental
 * @platform android
 */
export function ModalDrawerSheet(props: DrawerSheetProps) {
  return <NativeDrawerSheet {...props} type="modal" />;
}

/**
 * The surface of a `DismissibleNavigationDrawer`. Matches Compose's `DismissibleDrawerSheet`.
 *
 * @experimental
 * @platform android
 */
export function DismissibleDrawerSheet(props: DrawerSheetProps) {
  return <NativeDrawerSheet {...props} type="dismissible" />;
}

/**
 * The surface of a `PermanentNavigationDrawer`. Matches Compose's `PermanentDrawerSheet`.
 *
 * @experimental
 * @platform android
 */
export function PermanentDrawerSheet(props: DrawerSheetProps) {
  return <NativeDrawerSheet {...props} type="permanent" />;
}

/**
 * The label of a `NavigationDrawerItem`.
 */
function NavigationDrawerItemLabel(props: { children: ReactNode }) {
  return <Slot slotName="label">{props.children}</Slot>;
}

/**
 * The icon of a `NavigationDrawerItem`, before the label.
 */
function NavigationDrawerItemIcon(props: { children: ReactNode }) {
  return <Slot slotName="icon">{props.children}</Slot>;
}

/**
 * The badge of a `NavigationDrawerItem`, after the label.
 */
function NavigationDrawerItemBadge(props: { children: ReactNode }) {
  return <Slot slotName="badge">{props.children}</Slot>;
}

/**
 * A selectable item of a navigation drawer, with a pill-shaped indicator when selected.
 * Matches Compose's `NavigationDrawerItem`.
 *
 * @experimental
 * @platform android
 */
export function NavigationDrawerItem({
  modifiers,
  onClick,
  shape,
  ...restProps
}: NavigationDrawerItemProps) {
  return (
    <NavigationDrawerItemNativeView
      {...restProps}
      shape={parseJSXShape(shape)}
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      onButtonPressed={() => onClick?.()}
    />
  );
}

/**
 * The padding in dp that Material 3 recommends around a `NavigationDrawerItem`. Use it with the
 * `padding` modifier. Mirrors Compose's `NavigationDrawerItemDefaults.ItemPadding`.
 */
// The native module is untyped.
NavigationDrawerItem.ItemPadding = ExpoUIModule.NavigationDrawerItemPadding as Readonly<
  Required<PaddingValuesRecord>
>;
NavigationDrawerItem.Label = NavigationDrawerItemLabel;
NavigationDrawerItem.Icon = NavigationDrawerItemIcon;
NavigationDrawerItem.Badge = NavigationDrawerItemBadge;
