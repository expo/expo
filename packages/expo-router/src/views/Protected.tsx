import type { FunctionComponent, ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import { Group } from '../primitives';
import type { Href } from '../types';

/**
 * A route of the navigator that contains the `Protected` component, by its name, such as
 * `account` or `profile/[id]`.
 */
export type ProtectedRedirectRoute = { name: string; params?: object };

export type ProtectedRejectEvent = {
  /** The href that the navigation requested. */
  href: string;
};

export type ProtectedProps = {
  guard: boolean;
  /**
   * Where to go when `guard` is false. Without it, a navigation to the protected screen does
   * nothing, and a protected screen that shows falls back to the containing navigator's anchor.
   *
   * A route name of the same navigator, or a route name with params, replaces the protected
   * screen in the same render. Any other string or href object is a link that the protected
   * screen redirects to.
   */
  redirectTo?: Href | (string & {}) | ProtectedRedirectRoute;
  /**
   * Called after a navigation to the protected screen is rejected, so the app can explain why
   * nothing happened. It runs once for each rejected navigation, and replaces the development
   * warning.
   *
   * It is not called when `redirectTo` handles the navigation, for a prefetch, or when the layout
   * that contains this component is not mounted yet. When guards nest, only the outermost guard
   * that fails is called.
   */
  onReject?: (event: ProtectedRejectEvent) => void;
  children?: ReactNode;
};

export const Protected = Group as FunctionComponent<ProtectedProps>;

export function isProtectedReactElement(child: ReactNode): child is ReactElement<ProtectedProps> {
  return Boolean(
    isValidElement(child) && child.type === Group && child.props && 'guard' in (child.props as any)
  );
}
