import { requireNativeView } from 'expo';

import { type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface RectangleProps extends CommonViewModifierProps {}

const RectangleNativeView: React.ComponentType<RectangleProps> = requireNativeView(
  'ExpoUI',
  'RectangleView'
);

export function Rectangle(props: RectangleProps) {
  return <RectangleNativeView {...withModifiers(props)} />;
}

export interface RoundedRectangleProps extends CommonViewModifierProps {
  cornerRadius?: number;
}

const RoundedRectangleNativeView: React.ComponentType<RoundedRectangleProps> = requireNativeView(
  'ExpoUI',
  'RoundedRectangleView'
);

export function RoundedRectangle(props: RoundedRectangleProps) {
  return <RoundedRectangleNativeView {...withModifiers(props)} />;
}

export interface EllipseProps extends CommonViewModifierProps {}

const EllipseNativeView: React.ComponentType<EllipseProps> = requireNativeView(
  'ExpoUI',
  'EllipseView'
);

export function Ellipse(props: EllipseProps) {
  return <EllipseNativeView {...withModifiers(props)} />;
}

export interface UnevenRoundedRectangleProps extends CommonViewModifierProps {
  topLeadingRadius?: number;
  topTrailingRadius?: number;
  bottomLeadingRadius?: number;
  bottomTrailingRadius?: number;
}

const UnevenRoundedRectangleNativeView: React.ComponentType<UnevenRoundedRectangleProps> =
  requireNativeView('ExpoUI', 'UnevenRoundedRectangleView');

export function UnevenRoundedRectangle(props: UnevenRoundedRectangleProps) {
  return <UnevenRoundedRectangleNativeView {...withModifiers(props)} />;
}

export interface CapsuleProps extends CommonViewModifierProps {
  cornerStyle?: 'continuous' | 'circular';
}

const CapsuleNativeView: React.ComponentType<CapsuleProps> = requireNativeView(
  'ExpoUI',
  'CapsuleView'
);

export function Capsule(props: CapsuleProps) {
  return <CapsuleNativeView {...withModifiers(props)} />;
}

export interface CircleProps extends CommonViewModifierProps {}

const CircleNativeView: React.ComponentType<CircleProps> = requireNativeView(
  'ExpoUI',
  'CircleView'
);

export function Circle(props: CircleProps) {
  return <CircleNativeView {...withModifiers(props)} />;
}

export * from './ConcentricRectangle';
