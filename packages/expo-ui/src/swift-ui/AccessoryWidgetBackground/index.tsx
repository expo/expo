import { requireNativeView } from 'expo';

import { type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface AccessoryWidgetBackgroundProps extends CommonViewModifierProps {}

const AccessoryWidgetBackgroundNativeView: React.ComponentType<AccessoryWidgetBackgroundProps> =
  requireNativeView('ExpoUI', 'AccessoryWidgetBackgroundView');

export function AccessoryWidgetBackground(props: AccessoryWidgetBackgroundProps) {
  return <AccessoryWidgetBackgroundNativeView {...withModifiers(props)} />;
}
