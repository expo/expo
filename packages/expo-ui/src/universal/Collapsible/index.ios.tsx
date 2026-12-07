import { DisclosureGroup, Text } from '@expo/ui/swift-ui';

import { useAutoHost } from '../autoHost';
import { transformToModifiers } from '../transformStyle';
import type { CollapsibleProps } from './types';

/**
 * iOS implementation of `Collapsible`. Wraps SwiftUI's `DisclosureGroup`.
 */
export function Collapsible({
  isOpen,
  onOpenChange,
  label = '',
  labelStyle,
  children,
}: CollapsibleProps) {
  const autoHost = useAutoHost('fullWidth');
  const labelTextModifiers = labelStyle
    ? transformToModifiers(undefined, {}, undefined, {
        componentName: 'Collapsible',
        textStyle: labelStyle,
      })
    : undefined;

  return autoHost.render(
    <DisclosureGroup isExpanded={isOpen} onIsExpandedChange={onOpenChange}>
      <DisclosureGroup.Label>
        <Text modifiers={labelTextModifiers}>{label}</Text>
      </DisclosureGroup.Label>
      {children}
    </DisclosureGroup>
  );
}

export * from './types';
