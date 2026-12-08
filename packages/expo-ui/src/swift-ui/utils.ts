import { requireOptionalNative } from 'expo';
import type { ComponentType } from 'react';

import { createViewModifierEventListener, type GlobalEvent } from './modifiers/utils';
import type { CommonViewModifierProps } from './types';

/**
 * Looks up a native SwiftUI view exported by the `@expo/ui` package (Expo Modules v2).
 *
 * Only iOS has native views in `expo.packages`, while Android also loads `@expo/ui/swift-ui`
 * where `requireNative` would throw. Returns `null` at runtime when `@expo/ui` is unavailable
 * or the view is not defined as a v2 view.
 */
export function requireExpoUIView<Props>(name: string): ComponentType<Props> {
  return requireOptionalNative('@expo/ui')?.[name] ?? null;
}

/**
 * Attaches the `onGlobalEvent` handler for any `modifiers` on `props`.
 * Returns `props` untouched when no `modifiers` are passed.
 */
export function withModifiers<T extends CommonViewModifierProps>(
  props: T
): T & Partial<GlobalEvent> {
  if (!props.modifiers) {
    return props;
  }
  return {
    ...props,
    ...createViewModifierEventListener(props.modifiers),
  };
}
