'use client';

// Zoom transitions are iOS only, so other platforms never have a zoom source.
export function useZoomTransitionSourceId(): string | undefined {
  return undefined;
}
