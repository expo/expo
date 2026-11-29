import { requireNativeView } from 'expo';
import { type SFSymbol } from 'sf-symbols-typescript';

import { type ViewEvent } from '../../types';
import { createViewModifierEventListener } from '../modifiers/utils';
import { type CommonViewModifierProps } from '../types';

/**
 * The role of the button.
 * - `default` - The default button role.
 * - `cancel` - A button that cancels the current operation.
 * - `destructive` - A button that deletes data or performs a destructive action.
 * - `close` - A button that closes the view it is presented in. Given no `label` and no children,
 *   the system draws it as an xmark.
 */
export type ButtonRole = 'default' | 'cancel' | 'destructive' | 'close';

export interface ButtonProps extends CommonViewModifierProps {
  /**
   * A callback that is called when the button is pressed.
   */
  onPress?: () => void;
  /**
   * The name of the SF Symbol, or of a symbol or image in the app's asset catalog, to display in the button.
   * Only used when `label` is provided.
   */
  systemImage?: SFSymbol | (string & {});
  /**
   * Indicates the role of the button.
   */
  role?: ButtonRole;
  /**
   * The text label for the button. Use this for simple text buttons.
   */
  label?: string;
  /**
   * Custom content for the button label. Use this for custom label views.
   * Only nested elements are supported, not plain strings.
   */
  children?: React.ReactElement | React.ReactElement[];
  /**
   * Target identifier for the button, used for identifying which button was pressed in widgets and live activities.
   */
  target?: string;
}

type NativeButtonProps = Omit<ButtonProps, 'onPress'> & ViewEvent<'onButtonPress', void>;

const ButtonNativeView: React.ComponentType<NativeButtonProps> = requireNativeView(
  'ExpoUI',
  'Button'
);

/**
 * Displays a native button component.
 *
 * @example
 * ```tsx
 * import { Button } from '@expo/ui/swift-ui';
 * import { buttonStyle, controlSize, tint, disabled } from '@expo/ui/swift-ui/modifiers';
 *
 * <Button
 *   role="destructive"
 *   onPress={handlePress}
 *   label="Delete"
 *   modifiers={[
 *     buttonStyle('bordered'),
 *     controlSize('large'),
 *     tint('#FF0000'),
 *     disabled(true)
 *   ]}
 * />
 * ```
 */
export function Button(props: ButtonProps) {
  const { label, children, onPress, modifiers, ...restProps } = props;

  const baseProps = {
    ...restProps,
    modifiers,
    ...(modifiers ? createViewModifierEventListener(modifiers) : undefined),
    onButtonPress: onPress,
  };

  return (
    <ButtonNativeView {...baseProps} label={label}>
      {children}
    </ButtonNativeView>
  );
}
