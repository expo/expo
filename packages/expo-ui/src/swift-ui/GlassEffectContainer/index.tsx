import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface GlassEffectContainerProps extends CommonViewModifierProps {
  /**
   * The children of the `GlassEffectContainer` component.
   * These should be views with `.glassEffect()` modifiers applied.
   */
  children: React.ReactNode;
  /**
   * The spacing between glass elements in the container.
   * This controls how close elements need to be to start blending together.
   */
  spacing?: number;
}

type NativeGlassEffectContainerProps = GlassEffectContainerProps;

const GlassEffectContainerNativeView = requireExpoUIView<NativeGlassEffectContainerProps>(
  'GlassEffectContainerView'
);

export function GlassEffectContainer(props: GlassEffectContainerProps) {
  return <GlassEffectContainerNativeView {...withModifiers(props)} />;
}
