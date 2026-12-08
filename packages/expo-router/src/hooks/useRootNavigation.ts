'use client';

import { use } from 'react';

import { NavigationContainerRefContext } from '../react-navigation/core/NavigationContainerRefContext';

/**
 * @deprecated Use [`useNavigationContainerRef`](#usenavigationcontainerref) instead,
 * which returns a React `ref`.
 */
export function useRootNavigation() {
  return use(NavigationContainerRefContext) ?? null;
}
