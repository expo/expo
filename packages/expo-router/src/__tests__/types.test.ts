import type { ComponentProps } from 'react';

import type { Href, router, useRouter } from '../exports';
import type { NavigationOptions } from '../global-state/types';
import type { Stack as JSStack } from '../layouts/JSStack';
import type { ScreenProps } from '../useScreens';
import type { Navigator, Slot } from '../views/Navigator';

type Expect<T extends true> = T;
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type CallbackArgument<T> = T extends (arg: infer P) => unknown ? P : never;

export type _ScreenOptionsRouteKeyMayBeUndefined = Expect<
  Equal<CallbackArgument<NonNullable<ScreenProps['options']>>['route']['key'], string | undefined>
>;

export type _NavigatorLacksInitialRouteName = Expect<
  Equal<'initialRouteName' extends keyof ComponentProps<typeof Navigator> ? true : false, false>
>;
export type _SlotLacksInitialRouteName = Expect<
  Equal<'initialRouteName' extends keyof ComponentProps<typeof Slot> ? true : false, false>
>;
export type _JSStackLacksInitialRouteName = Expect<
  Equal<'initialRouteName' extends keyof ComponentProps<typeof JSStack> ? true : false, false>
>;

type DismissAll = (options?: { inTransition?: boolean }) => void;
export type _RouterDismissAllSignature = Expect<Equal<typeof router.dismissAll, DismissAll>>;
export type _UseRouterDismissAllSignature = Expect<
  Equal<ReturnType<typeof useRouter>['dismissAll'], DismissAll>
>;

export type _RouterCanGoBackSignature = Expect<Equal<typeof router.canGoBack, () => boolean>>;
export type _UseRouterCanGoBackSignature = Expect<
  Equal<ReturnType<typeof useRouter>['canGoBack'], () => boolean>
>;

type Back = (options?: { inTransition?: boolean }) => void;
export type _RouterBackSignature = Expect<Equal<typeof router.back, Back>>;
export type _UseRouterBackSignature = Expect<Equal<ReturnType<typeof useRouter>['back'], Back>>;

type Navigate = (href: Href, options?: NavigationOptions) => void;
export type _RouterNavigateSignature = Expect<Equal<typeof router.navigate, Navigate>>;
export type _UseRouterNavigateSignature = Expect<
  Equal<ReturnType<typeof useRouter>['navigate'], Navigate>
>;

export function _checkNavigateOptions(navigate: typeof router.navigate) {
  navigate('./settings', { relativeToDirectory: true });
  // @ts-expect-error relativeToDirectory only accepts a boolean.
  navigate('./settings', { relativeToDirectory: 'yes' });
}

type Replace = (href: Href, options?: NavigationOptions) => void;
export type _RouterReplaceSignature = Expect<Equal<typeof router.replace, Replace>>;
export type _UseRouterReplaceSignature = Expect<
  Equal<ReturnType<typeof useRouter>['replace'], Replace>
>;

export function _checkReplaceOptions(replace: typeof router.replace) {
  replace('/settings', { relativeToDirectory: true });
  // @ts-expect-error relativeToDirectory only accepts a boolean.
  replace('/settings', { relativeToDirectory: 'yes' });
}

describe('public types', () => {
  it('type-checks', () => {
    expect(true).toBe(true);
  });
});
