import {
  Button as ComposeButton,
  OutlinedButton,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';

import { useAutoHost } from '../autoHost';
import { useUniversalLifecycle } from '../hooks';
import { transformToModifiers } from '../transformStyle';
import type { ButtonProps, ButtonVariant } from './types';

export function Button({
  children,
  label,
  onPress,
  variant = 'filled',
  style,
  onAppear,
  onDisappear,
  disabled,
  hidden,
  testID,
  modifiers: extraModifiers,
}: ButtonProps) {
  useUniversalLifecycle(onAppear, onDisappear);
  const autoHost = useAutoHost('style', style);

  if (hidden) return null;

  const modifiers = transformToModifiers(
    autoHost.style,
    { disabled, hidden, testID },
    extraModifiers,
    { componentName: 'Button' }
  );

  const content = children ?? <Text>{label ?? ''}</Text>;
  const commonProps = {
    onClick: disabled ? undefined : onPress,
    enabled: !disabled,
    modifiers,
  };

  const ButtonComponent = variantComponentMap[variant];

  return autoHost.render(<ButtonComponent {...commonProps}>{content}</ButtonComponent>);
}

const variantComponentMap: Record<
  ButtonVariant,
  typeof ComposeButton | typeof OutlinedButton | typeof TextButton
> = {
  filled: ComposeButton,
  outlined: OutlinedButton,
  text: TextButton,
};

export * from './types';
