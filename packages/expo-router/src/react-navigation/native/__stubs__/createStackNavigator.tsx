'use client';
import type {
  DefaultNavigatorOptions,
  EventMapBase,
  NavigationListBase,
  ParamListBase,
  StackNavigationState,
  TypedNavigator,
} from '../../core';
import { createNavigatorFactory } from '../../core/createNavigatorFactory';
import { useNavigationBuilder } from '../../core/useNavigationBuilder';
import { StackRouter } from '../../routers/StackRouter';

const StackNavigator = (
  props: DefaultNavigatorOptions<
    ParamListBase,
    string | undefined,
    StackNavigationState<ParamListBase>,
    object,
    EventMapBase,
    unknown
  >
) => {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);

  return (
    <NavigationContent>{descriptors[state.routes[state.index]!.key]!.render()}</NavigationContent>
  );
};

export function createStackNavigator<ParamList extends ParamListBase>(): TypedNavigator<{
  ParamList: ParamList;
  NavigatorID: string | undefined;
  State: StackNavigationState<ParamList>;
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  ScreenOptions: {};
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  EventMap: {};
  NavigationList: NavigationListBase<ParamList>;
  Navigator: typeof StackNavigator;
}> {
  return createNavigatorFactory(StackNavigator)();
}
