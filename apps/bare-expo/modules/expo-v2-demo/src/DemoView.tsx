import { requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import { type ColorValue, processColor, type ViewProps } from 'react-native';

export type DemoViewProps = ViewProps & {
  title?: string;
  color?: ColorValue;
};

type NativeDemoViewProps = ViewProps & {
  title?: string;
  color?: number;
};

let NativeDemoView: ComponentType<NativeDemoViewProps> | null = null;

export function DemoView({ color, ...props }: DemoViewProps) {
  NativeDemoView ??= requireNativeView<NativeDemoViewProps>('ExpoV2Demo');
  return <NativeDemoView {...props} color={(processColor(color) as number | null) ?? undefined} />;
}
