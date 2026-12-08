'use client';

import { lazy, Suspense, type PropsWithChildren } from 'react';

const loadToast = () => import('./ToastView');
const LazyToastWrapper = lazy(() =>
  loadToast().then((module) => ({ default: module.ToastWrapper }))
);
export const Toast = lazy(() => loadToast().then((module) => ({ default: module.Toast })));

export function ToastWrapper({ children }: PropsWithChildren) {
  return (
    <Suspense fallback={null}>
      <LazyToastWrapper>{children}</LazyToastWrapper>
    </Suspense>
  );
}
