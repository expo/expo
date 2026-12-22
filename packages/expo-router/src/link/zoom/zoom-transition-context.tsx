'use client';

import { createContext } from 'react';

export type ZoomTransitionSourceContextValueType =
  | {
      identifier: string;
      hasZoomSource: boolean;
      addSource: () => void;
      removeSource: () => void;
    }
  | undefined;

export const ZoomTransitionSourceContext =
  createContext<ZoomTransitionSourceContextValueType>(undefined);

/**
 * Defines the screen bounds where interactive dismissal gestures are allowed for zoom transitions.
 *
 * @platform ios
 */
export interface DismissalBoundsRect {
  /**
   * Minimum X coordinate (left edge) where dismissal gestures are allowed.
   */
  minX?: number;
  /**
   * Maximum X coordinate (right edge) where dismissal gestures are allowed.
   */
  maxX?: number;
  /**
   * Minimum Y coordinate (top edge) where dismissal gestures are allowed.
   */
  minY?: number;
  /**
   * Maximum Y coordinate (bottom edge) where dismissal gestures are allowed.
   */
  maxY?: number;
}

export interface ZoomTransitionTargetContextValueType {
  identifier: string | null;
  dismissalBoundsRect: DismissalBoundsRect | undefined | null;
  setDismissalBoundsRect: (rect: DismissalBoundsRect | null) => void;
  addEnabler: () => void;
  removeEnabler: () => void;
  hasEnabler: boolean;
}

export const emptyZoomTransitionTarget: ZoomTransitionTargetContextValueType = {
  identifier: null,
  dismissalBoundsRect: null,
  setDismissalBoundsRect: () => {},
  addEnabler: () => {},
  removeEnabler: () => {},
  hasEnabler: false,
};

export const ZoomTransitionTargetContext =
  createContext<ZoomTransitionTargetContextValueType>(emptyZoomTransitionTarget);
