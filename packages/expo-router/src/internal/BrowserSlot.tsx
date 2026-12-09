'use client';

import { createContext, lazy, Suspense, use, type ComponentProps, type ReactNode } from 'react';

import type { Slot as LegacySlotComponent } from '../views/Navigator';

export const BrowserOutlet = createContext<ReactNode | undefined>(undefined);
const LegacySlot: typeof LegacySlotComponent = process.env.EXPO_SERVER
  ? require('../views/Navigator').Slot
  : lazy(() => import('../views/Navigator').then(({ Slot }) => ({ default: Slot })));

export function Slot(props: ComponentProps<typeof LegacySlotComponent>) {
  const outlet = use(BrowserOutlet);
  if (outlet !== undefined) return outlet;

  return (
    <Suspense fallback={null}>
      <LegacySlot {...props} />
    </Suspense>
  );
}
