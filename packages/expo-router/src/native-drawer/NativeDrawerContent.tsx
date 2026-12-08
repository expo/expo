'use client';

import { useMemo } from 'react';

import { DrawerNavigatorContent } from '../react-navigation/drawer/navigators/createDrawerNavigator';
import type { NativeDrawerContentProps, NativeDrawerType } from './types';
import { useKeepPermanentDrawerClosed } from './useKeepPermanentDrawerClosed';

const JS_DRAWER_TYPES = {
  modal: 'front',
  dismissible: 'slide',
  permanent: 'permanent',
} as const satisfies Record<NativeDrawerType, string>;

/**
 * Renders the JavaScript drawer on platforms without a native drawer. It has no header, as on Android.
 */
export function NativeDrawerContent({
  drawerType = 'modal',
  descriptors,
  ...props
}: NativeDrawerContentProps) {
  useKeepPermanentDrawerClosed(drawerType, props);
  const jsDescriptors = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(descriptors).map(([key, descriptor]) => [
          key,
          {
            ...descriptor,
            options: {
              ...descriptor.options,
              drawerType: JS_DRAWER_TYPES[drawerType],
              headerShown: false,
            },
          },
        ])
      ),
    [descriptors, drawerType]
  );
  return <DrawerNavigatorContent {...props} descriptors={jsDescriptors} />;
}
