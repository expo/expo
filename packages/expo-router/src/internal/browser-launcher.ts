import 'expo/internal/async-require';
import { createElement, startTransition, type ComponentType } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';

declare global {
  var __EXPO_ROUTER_HYDRATE__: boolean | undefined;
}

/** Mount the compiled production web entry without registering a native application. */
export function renderRootComponent(Component: ComponentType) {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('root');
  if (!container) throw new Error('Required HTML element with id "root" was not found.');
  startTransition(() => {
    const app = createElement(Component);
    if (globalThis.__EXPO_ROUTER_HYDRATE__) {
      hydrateRoot(container, app);
    } else {
      createRoot(container).render(app);
    }
  });
}
