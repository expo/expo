'use client';

import { lazy, Suspense } from 'react';

import { NoSSR } from './NoSSR';

const UnmatchedScreen = lazy(() =>
  import('./UnmatchedScreen').then((module) => ({ default: module.UnmatchedScreen }))
);

/** Default screen for unmatched routes. */
export function Unmatched() {
  return (
    <NoSSR>
      <Suspense fallback={null}>
        <UnmatchedScreen />
      </Suspense>
    </NoSSR>
  );
}
