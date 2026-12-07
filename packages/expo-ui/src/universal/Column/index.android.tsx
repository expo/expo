import { Column as ComposeColumn } from '@expo/ui/jetpack-compose';

import { useAutoHost } from '../autoHost';
import { useUniversalLifecycle } from '../hooks';
import { transformToModifiers } from '../transformStyle';
import type { UniversalAlignment } from '../types';
import type { ColumnProps } from './types';

const alignmentMap: Record<UniversalAlignment, 'start' | 'center' | 'end'> = {
  start: 'start',
  center: 'center',
  end: 'end',
};

export function Column({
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
}: ColumnProps) {
  useUniversalLifecycle(onAppear, onDisappear);
  const autoHost = useAutoHost('fullWidth', style);

  if (hidden) return null;

  const modifiers = transformToModifiers(
    autoHost.style,
    { onPress: disabled ? undefined : onPress, disabled, hidden, testID },
    extraModifiers,
    { componentName: 'Column' }
  );

  return autoHost.render(
    <ComposeColumn
      horizontalAlignment={alignmentMap[alignment]}
      verticalArrangement={spacing != null ? { spacedBy: spacing } : undefined}
      resolvesChildPercentages
      modifiers={modifiers}>
      {children}
    </ComposeColumn>
  );
}

export * from './types';
