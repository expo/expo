import type { FunctionComponent, ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import { Group } from '../primitives';
import type { Href } from '../types';

/**
 * A route of the navigator that contains the `Protected` component, by its name, such as
 * `account` or `profile/[id]`.
 */
export type ProtectedRedirectRoute = { name: string; params?: object };

export type ProtectedProps = {
  guard: boolean;
  /**
   * Where to go when `guard` is false. Without it, a navigation to the protected screen does
   * nothing, and a protected screen that shows falls back to the containing navigator's anchor.
   *
   * A route name or href that resolves directly to a screen in the same navigator instance
   * replaces the protected screen in the same render. Hrefs are deprecated and will be removed
   * in a future release.
   */
  redirectTo?: Href | (string & {}) | ProtectedRedirectRoute;
  children?: ReactNode;
};

export const Protected = Group as FunctionComponent<ProtectedProps>;

export function isProtectedReactElement(child: ReactNode): child is ReactElement<ProtectedProps> {
  return Boolean(
    isValidElement(child) && child.type === Group && child.props && 'guard' in (child.props as any)
  );
}
