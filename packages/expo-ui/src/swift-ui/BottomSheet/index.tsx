import { requireOptionalNative } from 'expo';
import { useState, type ComponentType, type ReactNode } from 'react';
import { type NativeSyntheticEvent } from 'react-native';

import { PresentedContent } from '../../PresentedContentContext';
import { Slot } from '../SlotView';
import { createViewModifierEventListener } from '../modifiers/utils';
import { type CommonViewModifierProps } from '../types';

export interface BottomSheetProps extends CommonViewModifierProps {
  /**
   * The sheet's content, mounted while presented and unmounted after dismiss. Wrap it in `Group`
   * to apply presentation modifiers.
   */
  children: ReactNode;
  /**
   * A view the sheet is anchored to, for example the `Button` that opens it. Rendered in place and
   * kept mounted, so presenting the sheet doesn't shift surrounding layout. Optional.
   */
  anchor?: ReactNode;
  /**
   * A view that fills the whole sheet behind its content, for example a `Rectangle` filled with a
   * material. Unlike the `presentationBackground` modifier, a material in a view stays translucent
   * on iOS 26 and later.
   */
  presentationBackground?: ReactNode;
  /**
   * Whether the `BottomSheet` is presented.
   */
  isPresented: boolean;
  /**
   * Callback function that is called when the `BottomSheet` presented state changes.
   */
  onIsPresentedChange: (isPresented: boolean) => void;
  /**
   * Callback function that is called after the `BottomSheet` has been fully dismissed.
   */
  onDismiss?: () => void;
  /**
   * When `true`, the sheet will automatically size itself to fit its content.
   * This sets the presentation detent to match the height of the children.
   * @default false
   */
  fitToContents?: boolean;
}

type NativeBottomSheetProps = Omit<
  BottomSheetProps,
  'onIsPresentedChange' | 'onDismiss' | 'anchor' | 'presentationBackground'
> & {
  onIsPresentedChange: (event: NativeSyntheticEvent<{ isPresented: boolean }>) => void;
  onDismiss: (event: NativeSyntheticEvent<object>) => void;
};

// Only iOS has native views in `expo.packages`. Android also loads this file
// (through `@expo/ui/swift-ui`), and there `requireNative` would throw.
const BottomSheetNativeView: ComponentType<NativeBottomSheetProps> =
  requireOptionalNative('@expo/ui')?.BottomSheetView;

/**
 * `BottomSheet` presents content from the bottom of the screen.
 */
function BottomSheet(props: BottomSheetProps) {
  const {
    modifiers,
    onIsPresentedChange,
    onDismiss,
    anchor,
    presentationBackground,
    children,
    ...restProps
  } = props;
  const [isMounted, setIsMounted] = useState(props.isPresented);

  if (props.isPresented && !isMounted) {
    setIsMounted(true);
  }

  // The anchor stays mounted so it's always visible; the content mounts on present and unmounts
  // after dismiss.
  return (
    <BottomSheetNativeView
      modifiers={modifiers}
      {...(modifiers ? createViewModifierEventListener(modifiers) : undefined)}
      {...restProps}
      onIsPresentedChange={({ nativeEvent: { isPresented } }) => {
        onIsPresentedChange?.(isPresented);
      }}
      onDismiss={() => {
        setIsMounted(false);
        onDismiss?.();
      }}>
      {anchor != null ? <Slot name="anchor">{anchor}</Slot> : null}
      {/* Only the sheet's content is presented in its own view controller. The anchor renders in
          place, in the React Native surface, so it stays outside `PresentedContent`. */}
      {isMounted ? (
        <PresentedContent>
          {presentationBackground != null ? (
            <Slot name="presentationBackground">{presentationBackground}</Slot>
          ) : null}
          {children}
        </PresentedContent>
      ) : null}
    </BottomSheetNativeView>
  );
}

export { BottomSheet };
