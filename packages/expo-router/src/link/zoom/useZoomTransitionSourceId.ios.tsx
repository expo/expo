'use client';

import { use } from 'react';

import { ZoomTransitionSourceContext } from './zoom-transition-context';

// Reads the active zoom source id from context, so a link can carry it as a private navigation
// option instead of rewriting its href. Returns `undefined` when the link has no zoom source.
export function useZoomTransitionSourceId(): string | undefined {
  const value = use(ZoomTransitionSourceContext);
  return value?.hasZoomSource ? value.identifier : undefined;
}
