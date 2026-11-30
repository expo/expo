import { requireOptionalNative } from 'expo';
import { type ComponentType, type ReactNode } from 'react';
import { type NativeSyntheticEvent } from 'react-native';

import { createViewModifierEventListener } from '../modifiers/utils';
import { type CommonViewModifierProps } from '../types';

export interface NavigationStackProps extends CommonViewModifierProps {
  /**
   * The root view of the stack, and the `NavigationDestination` views the stack can push. It is
   * displayed inside a navigation bar.
   */
  children: ReactNode;
  /**
   * The values of the views pushed on top of the root view, in the order they were pushed.
   * Leave it undefined to let the stack manage its own path.
   */
  path?: string[];
  /**
   * Callback function that is called when the stack pushes or pops a view, for example when a
   * `NavigationLink` is tapped or the user swipes back. Gets called with the new path.
   *
   * When `path` is set, the stack is controlled: a push takes effect once the new path comes back
   * through this prop.
   */
  onPathChange?: (path: string[]) => void;
}

type NativeNavigationStackProps = Omit<NavigationStackProps, 'onPathChange'> & {
  onPathChange?: (event: NativeSyntheticEvent<{ path: string[] }>) => void;
};

// Only iOS has native views in `expo.packages`. Android also loads this file
// (through `@expo/ui/swift-ui`), and there `requireNative` would throw.
const NavigationStackNativeView: ComponentType<NativeNavigationStackProps> =
  requireOptionalNative('@expo/ui')?.NavigationStackView;

/**
 * A view that displays a root view and enables you to present additional views over the root view.
 *
 * @example
 * ```tsx
 * const [path, setPath] = useState<string[]>([]);
 *
 * <NavigationStack path={path} onPathChange={setPath}>
 *   <List>
 *     <NavigationLink value="settings">
 *       <Text>Settings</Text>
 *     </NavigationLink>
 *   </List>
 *   <NavigationDestination value="settings">
 *     <SettingsScreen />
 *   </NavigationDestination>
 * </NavigationStack>
 * ```
 *
 * @platform ios
 */
export function NavigationStack(props: NavigationStackProps) {
  const { modifiers, onPathChange, ...restProps } = props;
  return (
    <NavigationStackNativeView
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      {...restProps}
      onPathChange={
        onPathChange
          ? ({ nativeEvent: { path } }) => {
              onPathChange(path);
            }
          : undefined
      }
    />
  );
}
