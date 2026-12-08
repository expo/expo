'use client';

import { INTERNAL_SLOT_NAME } from './constants';
import { resolveHref } from './link/href';
import { previewNavigation } from './link/preview/preview-navigation';
import type { NavigationProp, NavigationState } from './react-navigation/native';
import { useNavigation as useUpstreamNavigation } from './react-navigation/native';
import type { Href } from './types';

/**
 * Returns the navigation object for the current route. Use it to access
 * layout-specific functionality, such as `navigation.openDrawer()` in a
 * [Drawer](/router/advanced/drawer/) layout.
 *
 * @example
 * ```tsx app/index.tsx
 * import { useNavigation } from 'expo-router';
 *
 * export default function Route() {
 *   // Access the current navigation object for the current route.
 *   const navigation = useNavigation();
 *
 *   return (
 *     <View>
 *       <Text onPress={() => {
 *         // Open the drawer view.
 *         navigation.openDrawer();
 *       }}>
 *         Open Drawer
 *       </Text>
 *     </View>
 *   );
 * }
 * ```
 *
 * When using nested layouts, you can access higher-order layouts by passing a secondary argument denoting the layout route.
 * For example, `/menu/_layout.tsx` is nested inside `/app/orders/`, you can use `useNavigation('/orders/menu/')`.
 *
 * @example
 * ```tsx app/orders/menu/index.tsx
 * import { useNavigation } from 'expo-router';
 *
 * export default function MenuRoute() {
 *   const rootLayout = useNavigation('/');
 *   const ordersLayout = useNavigation('/orders');
 *
 *   // Same as the default results of `useNavigation()` when invoked in this route.
 *   const parentLayout = useNavigation('/orders/menu');
 * }
 * ```
 *
 * If you attempt to access a layout that doesn't exist, an error such as
 * `Could not find parent navigation with route "/non-existent"` is thrown.
 *
 *
 * @param parent An absolute layout path such as `/(root)`, or a relative path such as `../../` that moves up one navigator per `..` segment.
 * @returns The navigation object for the current route.
 *
 * @see [Navigating between pages](/router/basics/navigation/) for Router navigation,
 * and [Drawer](/router/advanced/drawer/) for layout-specific navigation methods.
 */
export function useNavigation<
  T = Omit<NavigationProp<ReactNavigation.RootParamList>, 'getState'> & {
    getState(): NavigationState | undefined;
  },
>(parent?: string | Href): T {
  const rnNavigation = useUpstreamNavigation<any>();

  if (parent === undefined) {
    // If no parent is provided, return the current navigation object
    return rnNavigation;
  }

  if (rnNavigation === previewNavigation) {
    // Keep the preview warning for named lookups.
    previewNavigation.getId();
    return rnNavigation;
  }

  if (typeof parent === 'object') {
    parent = resolveHref(parent);
  }

  if (parent.startsWith('../')) {
    const segments = (parent.endsWith('/') ? parent.slice(0, -1) : parent).split('/');
    if (!segments.every((segment) => segment === '..')) {
      throw new Error(
        `Invalid parent path "${parent}". Only "../" segments are allowed when using relative paths.`
      );
    }

    const levels = segments.length;
    let navigation = rnNavigation;
    for (let level = 0; level < levels; level++) {
      if (!navigation || navigation.getId() === INTERNAL_SLOT_NAME) break;
      navigation = navigation.getParent();
    }
    if (!navigation || navigation.getId() === INTERNAL_SLOT_NAME) {
      throw new Error(
        `Invalid parent path "${parent}". Cannot go up ${levels} levels from the current route.`
      );
    }

    return navigation;
  }

  const navigation =
    parent === '/'
      ? (rnNavigation.getParent('/expo-router/build/views/Navigator') ?? rnNavigation.getParent(''))
      : rnNavigation.getParent(parent);

  if (navigation) {
    return navigation;
  }

  if (
    parent.length > 1 &&
    parent.startsWith('/') &&
    parent.endsWith('/') &&
    !/\/\/|[?#]/.test(parent)
  ) {
    const alias = rnNavigation.getParent(parent.slice(0, -1));
    if (alias) {
      return alias;
    }
  }

  const ids: string[] = [];
  for (let ancestor = rnNavigation; ancestor; ancestor = ancestor.getParent()) {
    const id = ancestor.getId();
    if (id) ids.push(id);
  }

  throw new Error(
    `Could not find parent navigation with route "${parent}". Available routes are: '${ids.join("', '")}'`
  );
}
