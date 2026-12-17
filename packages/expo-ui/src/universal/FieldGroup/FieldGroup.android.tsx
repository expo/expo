import { LazyColumn, useMaterialColors } from '@expo/ui/jetpack-compose';

import { useAutoHost } from '../autoHost';
import { useUniversalLifecycle } from '../hooks';
import { transformToModifiers } from '../transformStyle';
import { groupFieldGroupChildren } from './groupChildren';
import type { FieldGroupProps } from './types';

/**
 * A scrollable container for grouped settings-style rows. On Android this
 * wraps a Jetpack Compose `LazyColumn` that mirrors the Material 3 settings
 * layout and adapts to the enclosing `<Host>`'s theme. Pass
 * `style={{ backgroundColor }}` to override the default background.
 */
export function FieldGroup(props: FieldGroupProps) {
  useUniversalLifecycle(props.onAppear, props.onDisappear);
  const autoHost = useAutoHost('fill', props.style);

  if (props.hidden) return null;

  return autoHost.render(<FieldGroupContent {...props} style={autoHost.style} />);
}

// Reads the palette inside the `Host`, where `useMaterialColors` returns the cached host palette.
function FieldGroupContent({
  children,
  style,
  disabled,
  testID,
  modifiers: extraModifiers,
}: FieldGroupProps) {
  const colors = useMaterialColors();
  const mergedStyle = { backgroundColor: colors.surface, ...style };
  const modifiers = transformToModifiers(mergedStyle, { disabled, testID }, extraModifiers, {
    componentName: 'FieldGroup',
  });

  return (
    <LazyColumn
      verticalArrangement={{ spacedBy: 24 }}
      contentPadding={{ start: 16, end: 16, top: 16, bottom: 16 }}
      modifiers={modifiers}>
      {groupFieldGroupChildren(children)}
    </LazyColumn>
  );
}
