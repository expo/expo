import { Row as ComposeRow } from '@expo/ui/jetpack-compose';

import { useAutoHost } from '../autoHost';
import { useUniversalLifecycle } from '../hooks';
import { transformToModifiers } from '../transformStyle';
import type { UniversalAlignment } from '../types';
import type { RowProps } from './types';

const alignmentMap: Record<UniversalAlignment, 'top' | 'center' | 'bottom'> = {
  start: 'top',
  center: 'center',
  end: 'bottom',
};

export function Row({
  children,
  alignment = 'start',
  spacing,
  style,
  onPress,
  onAppear,
  onDisappear,
  disabled,
  hidden,
  testID,
  modifiers: extraModifiers,
}: RowProps) {
  useUniversalLifecycle(onAppear, onDisappear);
  const autoHost = useAutoHost('fullWidth', style);

  if (hidden) return null;

  const modifiers = transformToModifiers(
    autoHost.style,
    { onPress: disabled ? undefined : onPress, disabled, hidden, testID },
    extraModifiers,
    { componentName: 'Row' }
  );

  return autoHost.render(
    <ComposeRow
      verticalAlignment={alignmentMap[alignment]}
      horizontalArrangement={spacing != null ? { spacedBy: spacing } : undefined}
      resolvesChildPercentages
      modifiers={modifiers}>
      {children}
    </ComposeRow>
  );
}

export * from './types';
