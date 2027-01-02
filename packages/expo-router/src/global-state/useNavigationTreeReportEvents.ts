'use client';

import * as Linking from 'expo-linking';
import * as React from 'react';

import { deliverNavigationRejection } from '../layouts/blockedRoutes';
import { mark } from '../performance';
import { useClientLayoutEffect } from '../react-navigation/core/useClientLayoutEffect';
import type { NavigationAction } from '../react-navigation/routers';
import { assertSafeExternalHref } from '../utils/url';
import type { BrowserHistoryAdapter } from './browserHistory.types';
import { internalNavigationEvents } from './internalNavigationEvents';
import { GlobalRemovalEventEmitterRegistryContext } from './removalPrevention';
import type { NavigationTreeReport, NavigationTreeReportEvent } from './useNavigationTreeReducer';

const warnedActions = new WeakSet<NavigationAction>();
// React can replay the same operation with a new report event ID.
const openedExternalUrlOperations = new WeakSet<object>();
// Outlives `consumedIds`, because a replay can report a rejection again after it was consumed.
const deliveredRejections = new Set<NavigationTreeReportEvent['id']>();

function warnUnhandledAction(action: NavigationAction) {
  if (process.env.NODE_ENV === 'production' || warnedActions.has(action)) {
    return;
  }
  warnedActions.add(action);

  const payload =
    typeof action.payload === 'object' && action.payload !== null ? action.payload : undefined;
  let message = `The action '${action.type}'${
    payload ? ` with payload ${JSON.stringify(payload)}` : ''
  } was not handled by any navigator.`;

  switch (action.type) {
    case 'NAVIGATE':
    case 'PUSH':
    case 'REPLACE':
    case 'JUMP_TO':
      if (payload && 'name' in payload && typeof payload.name === 'string') {
        message += `\n\nDo you have a route named '${payload.name}'?`;
      } else {
        message += '\n\nYou need to pass the name of the screen to navigate to. This may be a bug.';
      }
      break;
    case 'GO_BACK':
    case 'POP':
    case 'POP_TO_TOP':
      message += '\n\nIs there any screen to go back to?';
      break;
    case 'OPEN_DRAWER':
    case 'CLOSE_DRAWER':
    case 'TOGGLE_DRAWER':
      message += '\n\nIs your screen inside a Drawer navigator?';
      break;
  }

  console.error(
    `${message}\n\nThis is a development-only warning and won't be shown in production.`
  );
}

export function useNavigationTreeReportEvents(
  report: NavigationTreeReport | undefined,
  consumeReportEvents: (eventIds: readonly NavigationTreeReportEvent['id'][]) => void,
  browserHistory: BrowserHistoryAdapter
) {
  const emitterRegistry = React.use(GlobalRemovalEventEmitterRegistryContext)!;
  const consumedIds = React.useRef(new Set<NavigationTreeReportEvent['id']>());

  useClientLayoutEffect(() => {
    const reportIds = new Set(report?.events.map((event) => event.id));
    for (const id of consumedIds.current) {
      if (!reportIds.has(id)) {
        consumedIds.current.delete(id);
      }
    }
    if (report === undefined) {
      return;
    }

    const ids: NavigationTreeReportEvent['id'][] = [];
    for (const event of report.events) {
      if (consumedIds.current.has(event.id)) {
        continue;
      }
      consumedIds.current.add(event.id);
      ids.push(event.id);
      // A listener that throws must not stop the remaining events from being delivered.
      try {
        switch (event.type) {
          case 'unhandled-action':
            warnUnhandledAction(event.action);
            break;
          case 'prevented-routes':
            for (const routeKey of event.routeKeys) {
              emitterRegistry.emitRemovalEvent(routeKey, 'removePrevented', event.action);
            }
            break;
          case 'removed-routes':
            for (const routeKey of event.routeKeys) {
              emitterRegistry.emitRemovalEvent(routeKey, 'removed', event.action);
            }
            break;
          case 'action-dispatched':
            // `mark` does not throw, so it runs first and a throwing listener cannot skip it.
            mark('expo-router:action-dispatched', {
              actionType: event.action.type,
              actionId: event.actionId,
            });
            internalNavigationEvents.emit('actionDispatched', {
              actionType: event.action.type,
              payload: event.action.payload,
              state: event.state,
            });
            break;
          case 'browser-history':
            browserHistory.apply(event);
            break;
          case 'route-preloaded':
            internalNavigationEvents.emit('routePreloaded', {
              routeKey: event.routeKey,
              state: event.state,
            });
            break;
          case 'navigation-rejected':
            if (!deliveredRejections.has(event.id)) {
              deliveredRejections.add(event.id);
              deliverNavigationRejection(event.rejection, event.href);
            }
            break;
          case 'open-external-url':
            if (!openedExternalUrlOperations.has(event.identity)) {
              openedExternalUrlOperations.add(event.identity);
              try {
                assertSafeExternalHref(event.href);
              } catch (error) {
                console.warn(error instanceof Error ? error.message : error);
                break;
              }
              if (event.replace) {
                browserHistory.apply({ op: 'replace-location', href: event.href });
              } else {
                Linking.openURL(event.href);
              }
            }
            break;
        }
      } catch (error) {
        const message =
          typeof error === 'object' && error != null && 'message' in error ? error.message : error;
        console.warn(
          `An error occurred in a navigation event listener while handling ${event.type}: ${message}`
        );
      }
    }
    if (ids.length > 0) {
      consumeReportEvents(ids);
    }
  }, [browserHistory, consumeReportEvents, emitterRegistry, report]);
}
