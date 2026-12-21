'use client';

import * as React from 'react';

import type { QueuedRoutingIntent, RedirectAttempt, RoutingIntent } from './routingQueue';
import { PendingIntentsContext, RoutingQueueApiContext } from './routingQueueContext';
import type { NavigationTransitionMode } from './types';

type Props = {
  processIntent: (intent: QueuedRoutingIntent, inTransition: boolean) => void;
};

export function shouldUseTransition(
  intents: RoutingIntent[],
  mode: NavigationTransitionMode
): boolean {
  if (mode === 'never') return false;
  if (intents.some((intent) => intent.inTransition === false)) return false;

  if (mode === 'always') return true;

  mode satisfies 'preload-only';

  return intents.every((intent) => intent.inTransition === true || isPreloadIntent(intent));
}

function isPreloadIntent(intent: RoutingIntent): boolean {
  return intent.type === 'NAVIGATE_TO_HREF' && intent.payload.options.event === 'PRELOAD';
}

export function RoutingQueueDrainer({ processIntent }: Props) {
  const intents = React.use(PendingIntentsContext);
  const { dequeue, startTransition, transitionMode } = React.use(RoutingQueueApiContext)!;
  const lastProcessed = React.useRef<QueuedRoutingIntent[] | undefined>(undefined);

  React.useEffect(() => {
    if (intents.length === 0 || lastProcessed.current === intents) {
      return;
    }
    // Strict Mode re-runs the mount effect with the same array before `dequeue` updates state.
    lastProcessed.current = intents;
    // TODO(@ubax): Navigation runs in a transition, so a destination that suspends keeps the
    // current screen visible and never renders `SuspenseFallback` (including the web dev
    // "Bundling..." toast for async routes). Design a fallback UX for pending navigation.
    // Dequeue urgently so a later enqueue is not rebased on a stale queue.
    dequeue(intents);
    const inTransition = shouldUseTransition(intents, transitionMode);
    const process = () => {
      // Strict Mode can enqueue the same redirect twice before the queue drains.
      const redirects = new Set<RedirectAttempt>();
      for (const intent of intents) {
        const { redirect } = intent;
        if (redirect) {
          if (redirect.isComplete() || redirects.has(redirect)) {
            continue;
          }
          redirects.add(redirect);
        }
        // Only catches errors thrown while dispatching. The navigation reducer runs
        // during the next render, so errors from it surface there, not here.
        try {
          processIntent(intent, inTransition);
        } catch (error) {
          const message =
            typeof error === 'object' && error != null && 'message' in error
              ? error.message
              : error;
          console.warn(
            `An error occurred when trying to handle navigation action ${JSON.stringify(intent)}: ${message}`
          );
        }
      }
    };

    if (inTransition) {
      startTransition(process);
    } else {
      process();
    }
  }, [dequeue, intents, processIntent, startTransition, transitionMode]);

  return null;
}
