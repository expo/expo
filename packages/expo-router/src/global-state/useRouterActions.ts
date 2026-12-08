'use client';

import { use, useMemo } from 'react';

import { createImperativeRouter, throwMissingRoutingQueue } from './router';
import { RoutingQueueApiContext } from './routingQueueContext';

export function useRouterActions(): ReturnType<typeof createImperativeRouter> {
  const { enqueue, setTransitionMode, historyRef } = use(RoutingQueueApiContext) ?? {};
  return useMemo(
    () =>
      createImperativeRouter(
        enqueue ?? throwMissingRoutingQueue,
        setTransitionMode ?? throwMissingRoutingQueue,
        historyRef
      ),
    [enqueue, setTransitionMode, historyRef]
  );
}
