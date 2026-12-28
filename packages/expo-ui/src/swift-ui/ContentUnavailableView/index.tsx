import { type ReactNode } from 'react';
import { type SFSymbol } from 'sf-symbols-typescript';

import { Slot } from '../SlotView';
import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface ContentUnavailableViewProps extends CommonViewModifierProps {
  /**
   * A short title that describes why the content is not available.
   */
  title?: string;

  /**
   * SF Symbol indicating why the content is not available.
   */
  systemImage?: SFSymbol;

  /**
   * Description of why the content is not available.
   */
  description?: string;

  /**
   * Controls shown below the description, such as a `Button` that tries again.
   */
  actions?: ReactNode;
}

type NativeContentUnavailableViewProps = Omit<ContentUnavailableViewProps, 'actions'> & {
  children?: ReactNode;
};

const ContentUnavailableViewNativeView =
  requireExpoUIView<NativeContentUnavailableViewProps>('ContentUnavailableView');

/**
 * Displays a native Swift UI ContentUnavailableView.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 */
export function ContentUnavailableView(props: ContentUnavailableViewProps) {
  const { actions, ...restProps } = props;
  return (
    <ContentUnavailableViewNativeView {...withModifiers(restProps)}>
      {actions != null ? <Slot name="actions">{actions}</Slot> : null}
    </ContentUnavailableViewNativeView>
  );
}
