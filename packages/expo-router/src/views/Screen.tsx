'use client';
import type { ReactElement, ReactNode } from 'react';
import { isValidElement, useCallback, useInsertionEffect, useRef } from 'react';

import { useNavigation } from '../useNavigation';
import { useSafeLayoutEffect } from './useSafeLayoutEffect';

export type ScreenProps<TOptions extends Record<string, any> = Record<string, any>> = {
  /**
   * Name is required when used inside a Layout component.
   *
   * When used in a route, this can be an absolute path like `/(root)` to the parent route or a relative path like `../../` to the parent route.
   * This should not be used inside of a Layout component.
   * @example `/(root)` maps to a layout route `/app/(root).tsx`.
   */
  name?: string;
  options?: TOptions;
};

/** Component for setting the current screen's options dynamically. */
export function Screen<TOptions extends object = object>({ name, options }: ScreenProps<TOptions>) {
  if (name) {
    throw new Error(
      `The name prop on the Screen component may only be used when it is inside a Layout route`
    );
  }
  const navigation = useNavigation();
  const pendingOptions = useRef<TOptions | undefined>(undefined);

  const applyPendingOptions = useCallback(() => {
    const options = pendingOptions.current;
    pendingOptions.current = undefined;
    if (options && Object.keys(options).length) {
      // React Navigation will infinitely loop in some cases if an empty object is passed to setOptions.
      // https://github.com/expo/router/issues/452
      navigation.setOptions(options);
    }
  }, [navigation]);

  // React runs insertion effects, and no layout effects, in a route that an `Activity` hides.
  useInsertionEffect(() => {
    pendingOptions.current = options;
    Promise.resolve().then(applyPendingOptions);
    return () => {
      pendingOptions.current = undefined;
    };
  }, [applyPendingOptions, options]);

  useSafeLayoutEffect(applyPendingOptions, [applyPendingOptions, options]);

  return null;
}

export function isScreen(
  child: ReactNode,
  contextKey?: string
): child is ReactElement<ScreenProps & { name: string }> {
  if (isValidElement(child) && child && child.type === Screen) {
    if (
      typeof child.props === 'object' &&
      child.props &&
      'name' in child.props &&
      !child.props.name
    ) {
      throw new Error(
        `<Screen /> component in \`default export\` at \`app${contextKey}/_layout\` must have a \`name\` prop when used as a child of a Layout Route.`
      );
    }

    if (process.env.NODE_ENV !== 'production') {
      if (
        ['children', 'component', 'getComponent'].some(
          (key) => child.props && typeof child.props === 'object' && key in child.props
        )
      ) {
        throw new Error(
          `<Screen /> component in \`default export\` at \`app${contextKey}/_layout\` must not have a \`children\`, \`component\`, or \`getComponent\` prop when used as a child of a Layout Route`
        );
      }
    }

    return true;
  }

  return false;
}
