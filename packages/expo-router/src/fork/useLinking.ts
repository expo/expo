import { type RefObject, use, useEffect } from 'react';

import {
  completeParsedState,
  createSeededRootState,
} from '../global-state/createSeededNavigationState';
import { RouterConfigContext } from '../global-state/routerConfigContext';
import { withLoadedLayouts } from '../layoutAnchor';
import type {
  LinkingOptions,
  NavigationContainerRef,
  ParamListBase,
} from '../react-navigation/native';
import { ROOT_CHAIN } from '../react-navigation/routers/stateKeys';
import { getSingularId } from '../utils/getSingularId';
import { extractExpoPathFromURL } from './extractPathFromURL';
import { getStateFromPath as getStateFromPathDefault, type ResultState } from './getStateFromPath';

const linkingHandlers: symbol[] = [];

// A handoff starts from the same active Slot stack even when the next action needs StackRouter.
function appendSlotVisit(initial: ResultState | undefined, target: ResultState): ResultState {
  if (!initial) return target;
  const index = initial.index ?? initial.routes.length - 1;
  const previous = initial.routes[index];
  const route = target.routes[target.index ?? target.routes.length - 1]!;
  if (
    previous?.state &&
    route.state &&
    previous.name === route.name &&
    getSingularId(previous.name, previous) === getSingularId(route.name, route)
  ) {
    const routes = initial.routes.slice(0, index + 1);
    routes[index] = { ...route, state: appendSlotVisit(previous.state, route.state) };
    return { ...initial, routes, index };
  }
  const routes = [...initial.routes.slice(0, index + 1), route];
  return { ...initial, routes, index: routes.length - 1 };
}

type Options = LinkingOptions<ParamListBase>;

export function useLinking(
  _ref: RefObject<NavigationContainerRef<ParamListBase> | null>,
  {
    prefixes,
    config,
    getInitialURL = getInitialURLWithTimeout,
    getStateFromPath = getStateFromPathDefault,
  }: Options
) {
  const routerConfig = use(RouterConfigContext);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') {
      return undefined;
    }

    if (linkingHandlers.length) {
      console.warn(
        'Your app mounted a second time while the first instance was still handling deep links. Make sure that the app renders only one root component.'
      );
    }

    const handler = Symbol();

    linkingHandlers.push(handler);

    return () => {
      const index = linkingHandlers.indexOf(handler);

      if (index > -1) {
        linkingHandlers.splice(index, 1);
      }
    };
  }, []);

  // `NavigationContainer` only consumes this function from the first render, keeping initialization options consistent.
  const getInitialState = () => {
    const getStateFromURL = (url: string | null | undefined) => {
      let path = url ? extractExpoPathFromURL(prefixes, url) : undefined;
      if (path !== undefined && !path.startsWith('/')) {
        path = `/${path}`;
      }

      let parsedState = path ? getStateFromPath(path, config) : undefined;
      const handoff = routerConfig?.browserHistoryHandoff;
      if (handoff?.restoreStack) {
        let stack: ResultState | undefined;
        let previous: string | undefined;
        for (const entry of handoff.entries.slice(0, handoff.index + 1)) {
          const href = entry.qualifiedPath ?? entry.path;
          const target = getStateFromPath(href, config);
          const hashOnly =
            previous !== undefined &&
            href !== previous &&
            href.split('#', 1)[0] === previous.split('#', 1)[0];
          if (target && !hashOnly) stack = appendSlotVisit(stack, target);
          previous = href;
        }
        parsedState = stack ?? parsedState;
      }
      const routeNode = routerConfig?.routeNode;
      return routeNode
        ? withLoadedLayouts(() => createSeededRootState(parsedState, routeNode))
        : completeParsedState(parsedState, ROOT_CHAIN);
    };
    const url = getInitialURL();

    if (typeof url !== 'string' && url != null) {
      return url.then(getStateFromURL);
    }

    return getStateFromURL(url);
  };

  return {
    getInitialState,
  };
}

export function getInitialURLWithTimeout(): string | null | Promise<string | null> {
  return typeof window === 'undefined' ? '' : window.location.href;
}
