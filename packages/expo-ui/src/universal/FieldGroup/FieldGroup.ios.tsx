import { Form } from '@expo/ui/swift-ui';

import { useAutoHost } from '../autoHost';
import { transformToModifiers } from '../transformStyle';
import type { FieldGroupProps } from './types';

/**
 * A scrollable container for grouped settings-style rows. On iOS this wraps
 * SwiftUI's [`Form`](https://developer.apple.com/documentation/swiftui/form).
 */
export function FieldGroup({
  children,
  style,
  onAppear,
  onDisappear,
  disabled,
  hidden,
  testID,
  modifiers: extraModifiers,
}: FieldGroupProps) {
  const autoHost = useAutoHost('fill', style);
  const modifiers = transformToModifiers(
    autoHost.style,
    { onAppear, onDisappear, disabled, hidden, testID },
    extraModifiers,
    { componentName: 'FieldGroup' }
  );

  return autoHost.render(<Form modifiers={modifiers}>{children}</Form>);
}
