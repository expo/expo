'use client';

import { NoSSR } from './NoSSR';
import { UnmatchedScreen } from './UnmatchedScreen';

/** Default screen for unmatched routes. */
export function Unmatched() {
  return (
    <NoSSR>
      <UnmatchedScreen />
    </NoSSR>
  );
}
