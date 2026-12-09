'use client';

import { lazy, type ComponentProps } from 'react';

const loadBottomTabs = () => import('./BottomTabView');

// Use the synchronous views in the renderer so the tab markup can stream without a fallback.
const views =
  process.env.EXPO_SERVER || process.env.NODE_ENV === 'test'
    ? (require('./BottomTabView') as typeof import('./BottomTabView'))
    : {
        BottomTabBar: lazy(() =>
          loadBottomTabs().then(({ BottomTabBar }) => ({ default: BottomTabBar }))
        ),
        BottomTabView: lazy(() =>
          loadBottomTabs().then(({ BottomTabView }) => ({ default: BottomTabView }))
        ),
      };

export function BottomTabBar(props: ComponentProps<typeof views.BottomTabBar>) {
  return <views.BottomTabBar {...props} />;
}

export function BottomTabView(props: ComponentProps<typeof views.BottomTabView>) {
  return <views.BottomTabView {...props} />;
}
