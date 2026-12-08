import type { DrawerNavigatorCreateProps } from '../react-navigation/drawer/navigators/createDrawerNavigator';
import type { NavigatorContentProps } from '../standard-navigation';

export type NativeDrawerOptions = {
  /**
   * The label of the drawer item. Defaults to the route name.
   */
  title?: string;
  /**
   * Whether a swipe opens and closes the drawer while this route is focused.
   * `navigation.openDrawer()`, `navigation.closeDrawer()`, and system Back still work.
   * On web, the JavaScript drawer turns off the swipe by default.
   * @default true
   */
  swipeEnabled?: boolean;
  /**
   * Hides the drawer item. If the route is focused, the navigator redirects to its initial visible
   * route.
   * @default false
   */
  hidden?: boolean;
};

/**
 * The Material 3 drawer type.
 * - `modal`: opens over the content and covers it with a scrim.
 * - `dismissible`: pushes the content aside when it opens.
 * - `permanent`: always visible next to the content. It has no open or closed state.
 */
export type NativeDrawerType = 'modal' | 'dismissible' | 'permanent';

export type NativeDrawerConfig = {
  /**
   * The drawer type. A change remounts the screens of the drawer, so use one type for each layout.
   * @default 'modal'
   */
  drawerType?: NativeDrawerType;
};

export type NativeDrawerContentProps = NavigatorContentProps<
  NativeDrawerOptions,
  Record<string, never>,
  NativeDrawerConfig,
  DrawerNavigatorCreateProps
>;
