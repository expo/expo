import { type ViewEvent } from '../../types';
import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';
import { ListForEach } from './ListForEach';

export { ListForEach, type ListForEachProps, type ListForEachElementsProps } from './ListForEach';

const ListNativeView = requireExpoUIView<NativeListProps>('ListView');

function transformListProps(props: Omit<ListProps, 'children'>): Omit<NativeListProps, 'children'> {
  return {
    ...withModifiers(props),
    onSelectionChange: ({ nativeEvent: { selection } }) => props?.onSelectionChange?.(selection),
  };
}

export interface ListProps extends CommonViewModifierProps {
  /**
   * The children elements to be rendered inside the list.
   */
  children: React.ReactNode;

  /**
   * The currently selected item tags.
   */
  selection?: (string | number)[];

  /**
   * Callback triggered when the selection changes in a list.
   * Returns an array of selected item tags.
   */
  onSelectionChange?: (selection: (string | number)[]) => void;
}

/**
 * SelectItemEvent represents an event triggered when the selection changes in a list.
 */
type SelectItemEvent = ViewEvent<'onSelectionChange', { selection: (string | number)[] }>;

type NativeListProps = Omit<ListProps, 'onSelectionChange'> &
  SelectItemEvent & {
    children: React.ReactNode;
  };

/**
 * A list component that renders its children using a native SwiftUI `List`.
 */
export function List(props: ListProps) {
  const { children, ...nativeProps } = props;
  return <ListNativeView {...transformListProps(nativeProps)}>{children}</ListNativeView>;
}

List.ForEach = ListForEach;
