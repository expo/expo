import type { ParamListBase, StackNavigationState } from '../react-navigation/native';
import type {
  NavigatorContentProps,
  StandardUseNavigationBuilderOptions,
} from '../standard-navigation';

export type PaneLayoutContentProps = NavigatorContentProps<object>;

export type PaneLayoutScreenOptions = StandardUseNavigationBuilderOptions<
  StackNavigationState<ParamListBase>,
  object,
  Record<string, never>
>['screenOptions'];
