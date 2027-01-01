import React, {
  forwardRef,
  useMemo,
  type CSSProperties,
  type ForwardRefExoticComponent,
  type Component,
  type RefAttributes,
} from 'react';
import { StyleSheet, type ViewProps } from 'react-native';

import { Slot as RUISlot, type SlotProps } from './RadixSlot';

/**
 * `mergeProps` merges `style` with an object spread, so a style function on the child becomes an
 * empty object. When <Slot /> has no style of its own, the function is moved onto <Slot /> and
 * removed from the child, so `mergeProps` never enters its `style` branch.
 *
 * @see https://github.com/expo/expo/issues/32775
 */
function hoistChildStyle(children: React.ReactNode, slotStyle: CSSProperties | undefined) {
  if (
    slotStyle !== undefined ||
    !React.isValidElement<Record<string, unknown>>(children) ||
    typeof children.props.style !== 'function'
  ) {
    return { style: slotStyle, children };
  }

  const { style: childStyle, ...childProps } = children.props;
  return {
    // Radix types `style` as CSS properties, while a React Native `Pressable` also accepts a function.
    style: childStyle as CSSProperties,
    children: React.createElement(children.type, { ...childProps, key: children.key }),
  };
}

/**
 * RadixUI has special logic to handle the merging of `style` and `className` props.
 * On the web styles are not allowed so Radix does not handle this scenario.
 * This could be fixed upstream (PR open), but it may not as RN is not their target
 * platform.
 *
 * This shim calls `StyleSheet.flatten` on the styles before we render the <Slot />
 *
 * @see https://github.com/expo/expo/issues/31352
 * @see https://github.com/radix-ui/primitives/issues/3107
 * @param Component
 * @returns
 */
function ShimSlotForReactNative(Component: typeof RUISlot) {
  return forwardRef<HTMLElement, SlotProps>(function RNSlotHOC({ style, children, ...props }, ref) {
    // Radix types `style` as CSS properties, while React Native callers pass style arrays.
    // On web, `StyleSheet.flatten` returns `{}` for a falsy style, so skip it to keep `undefined`.
    const flattenedStyle = useMemo(
      () =>
        style
          ? ((StyleSheet.flatten(style as ViewProps['style']) ?? undefined) as
              | CSSProperties
              | undefined)
          : undefined,
      [style]
    );
    if (process.env.NODE_ENV !== 'production') {
      if (React.isValidElement<{ style?: unknown }>(children)) {
        if (Array.isArray(children.props.style)) {
          throw new Error(
            `[expo-router]: You are passing an array of styles to a child of <Slot>. Consider flattening the styles with StyleSheet.flatten before passing them to the child component.`
          );
        }
        if (typeof children.props.style === 'function' && flattenedStyle !== undefined) {
          throw new Error(
            `[expo-router]: You are passing a style function to a child of <Slot> while <Slot> also has a style. Consider combining both in the child function.`
          );
        }
      }
    }

    const hoisted = hoistChildStyle(children, flattenedStyle);
    return (
      <Component ref={ref} {...props} style={hoisted.style}>
        {hoisted.children}
      </Component>
    );
  });
}

export interface Slot<
  Props = ViewProps,
  Ref = Component<ViewProps>,
> extends ForwardRefExoticComponent<Props & RefAttributes<Ref>> {}

export const Slot: Slot = ShimSlotForReactNative(RUISlot) as Slot;
