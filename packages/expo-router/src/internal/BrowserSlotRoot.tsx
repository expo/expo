'use client';

import {
  Fragment,
  lazy,
  Suspense,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ContextType,
  type PropsWithChildren,
  type ReactNode,
} from 'react';

import type { ExpoRoot, ExpoRootProps } from '../ExpoRoot';
import { Route, type LoadedRoute, type RouteNode } from '../Route';
import type { BrowserHistoryHandoff } from '../global-state/browserHistory.types';
import { RouteInfoProvider } from '../global-state/routeInfoContext';
import {
  ImperativeRoutingQueueBridge,
  PendingIntentsContext,
  RoutingQueueApiContext,
  RoutingQueueProvider,
} from '../global-state/routingQueueContext';
import { resolveHrefStringWithSegments, resolveHrefWithRepeatedParams } from '../link/href';
import { LinkPreviewContextProvider } from '../link/preview/LinkPreviewContext';
import { LoaderContext } from '../loaders/LoaderContext';
import { LoaderRouteLifecycle } from '../loaders/LoaderRouteLifecycle';
import { readLoaderData } from '../loaders/readLoaderData';
import { resolveLoaderPath } from '../loaders/resolveLoaderPath';
import { fetchLoader } from '../loaders/utils';
import { stripGroupSegmentsFromPath, getContextKey } from '../matchers';
import { CanDismissContext } from '../react-navigation/core/CanDismissContext';
import { CanGoBackContext } from '../react-navigation/core/CanGoBackContext';
import { NavigationContainerRefContext } from '../react-navigation/core/NavigationContainerRefContext';
import { NavigationFocusedRouteStateContext } from '../react-navigation/core/NavigationFocusedRouteStateContext';
import { IsFocusedContext } from '../react-navigation/core/useIsFocused';
import type { RequireContext, UnknownInputParams } from '../types';
import { shouldLinkExternally } from '../utils/url';
import { Try } from '../views/Try';
import { BrowserOutlet } from './BrowserSlot';
import { matchBrowserSlot, type BrowserSlotMatch } from './browser-slot-match';
import type { CompiledRouteGraph } from './compiled-routing';

// Server exports render the compatibility branch in the first HTML shell as well.
const LegacyRoot: typeof ExpoRoot = process.env.EXPO_SERVER
  ? require('../ExpoRoot').ExpoRoot
  : lazy(() => import('../ExpoRoot').then(({ ExpoRoot }) => ({ default: ExpoRoot })));
const NativeShell: typeof DomShell = process.env.EXPO_SERVER
  ? require('../SafeAreaProvider').SafeAreaProvider
  : lazy(() =>
      import('../SafeAreaProvider').then(({ SafeAreaProvider }) => ({ default: SafeAreaProvider }))
    );

function DomShell({ children }: PropsWithChildren) {
  return (
    <div
      style={{
        display: 'flex',
        flex: 1,
        flexDirection: 'column',
        minHeight: 0,
        minWidth: 0,
        position: 'relative',
      }}>
      {children}
    </div>
  );
}

const historyKey = '__expoRouterSlot';
type HistoryState = { owner: string; index: number };
type Location = {
  path: string;
  match: BrowserSlotMatch | null;
  index: number;
  historyHandoff?: BrowserHistoryHandoff;
};
type BrowserSlotRootProps = Omit<ExpoRootProps, 'compiledRouteGraph'> & {
  compiledRouteGraph?: CompiledRouteGraph | null;
  /** A match already evaluated for this location during the server render. */
  initialRouteMatch?: BrowserSlotMatch | null;
};

function readModule(context: RequireContext, key: string): LoadedRoute | PromiseLike<LoadedRoute> {
  const module = context(key);
  return module?._result ?? module;
}

function RouteFrame({
  frame,
  info,
  context,
  outlet,
}: {
  frame: BrowserSlotMatch['frames'][number];
  info: BrowserSlotMatch['info'];
  context: RequireContext;
  outlet: ReactNode;
}) {
  const { node, params, loader } = frame;
  const module = readModule(context, node.contextKey);
  const { default: Screen, ErrorBoundary } = 'then' in module ? use(module) : module;
  const route = useMemo<RouteNode>(
    () => ({ ...node, children: [], loadRoute: () => ({ default: Screen }) }),
    [node, Screen]
  );
  const screen = Screen ? <Screen segment={node.route} /> : null;
  return (
    <Route node={route} params={params}>
      <BrowserOutlet value={outlet}>
        {loader && (
          <LoaderRouteLifecycle path={resolveLoaderPath(getContextKey(node.contextKey), info)} />
        )}
        {ErrorBoundary ? <Try catch={ErrorBoundary}>{screen}</Try> : screen}
      </BrowserOutlet>
    </Route>
  );
}

function browserPath() {
  return window.location.pathname + window.location.search + window.location.hash;
}

function toPublicPath(path: string) {
  // Preserve query and fragment bytes while excluding Expo's group selectors from the address bar.
  const suffix = path.search(/[?#]/);
  const pathname = suffix === -1 ? path : path.slice(0, suffix);
  return (stripGroupSegmentsFromPath(pathname) || '/') + (suffix === -1 ? '' : path.slice(suffix));
}

function browserSlotEntryId(owner: string, index: number) {
  return `expo-slot:${owner}:${index}`;
}

function handOffHistory(paths: string[], owner: string, index: number): BrowserHistoryHandoff {
  return {
    index,
    entries: paths.map((qualifiedPath, entryIndex) => ({
      id: browserSlotEntryId(owner, entryIndex),
      path: toPublicPath(qualifiedPath),
      qualifiedPath,
    })),
  };
}

function pathFromLocation(location?: URL | string) {
  if (location === undefined) return typeof window === 'undefined' ? '/' : browserPath();
  const url = typeof location === 'string' ? new URL(location, 'http://localhost') : location;
  return url.pathname + url.search + url.hash;
}

export function BrowserRoot({
  wrapper: Wrapper = Fragment,
  location,
  context,
  compiledRouteGraph: graph,
  initialRouteMatch,
  ...props
}: BrowserSlotRootProps) {
  const [current, setCurrent] = useState<Location>(() => {
    const path = pathFromLocation(location);
    const match =
      initialRouteMatch === undefined
        ? ((graph && matchBrowserSlot(graph, path)) ?? null)
        : initialRouteMatch;
    return { path, match, index: 0 };
  });

  return (
    <Wrapper>
      <Suspense fallback={null}>
        {graph && current.match ? (
          <RoutingQueueProvider>
            <BrowserNavigation
              graph={graph}
              context={context}
              current={{ ...current, match: current.match }}
              setCurrent={setCurrent}
            />
          </RoutingQueueProvider>
        ) : (
          <LegacyRoot
            {...props}
            context={context}
            compiledRouteGraph={graph}
            location={current.path}
            browserHistoryHandoff={current.historyHandoff}
          />
        )}
      </Suspense>
    </Wrapper>
  );
}

function BrowserNavigation({
  graph,
  context,
  current,
  setCurrent,
}: {
  graph: CompiledRouteGraph;
  context: RequireContext;
  current: Location & { match: BrowserSlotMatch };
  setCurrent: (location: Location) => void;
}) {
  const queue = use(RoutingQueueApiContext)!;
  const pending = use(PendingIntentsContext);
  const loaderContext = use(LoaderContext);
  const historyOwner = useRef('');
  // Store the qualified href for group variants whose public browser URLs are identical.
  const entries = useRef([current.path]);
  const latest = useRef<Location>(current);
  const { frames, state, info } = current.match;

  useLayoutEffect(() => {
    historyOwner.current ||= Math.random().toString(36).slice(2);
    const owner = historyOwner.current;
    const { index } = latest.current;
    window.history.replaceState(
      {
        ...window.history.state,
        id: browserSlotEntryId(owner, index),
        [historyKey]: { owner, index },
      },
      ''
    );

    const onPopState = (event: PopStateEvent) => {
      const entry: HistoryState | undefined = event.state?.[historyKey];
      const tracked =
        entry != null &&
        entry.owner === historyOwner.current &&
        entries.current[entry.index] !== undefined;
      const index = tracked ? entry.index : 0;
      const path = tracked ? entries.current[index]! : browserPath();
      const match = matchBrowserSlot(graph, path);
      if (!tracked && match) {
        const owner = (historyOwner.current = Math.random().toString(36).slice(2));
        entries.current = [path];
        window.history.replaceState(
          {
            ...window.history.state,
            id: browserSlotEntryId(owner, index),
            [historyKey]: { owner, index },
          },
          ''
        );
      }
      const next = {
        path,
        index,
        match,
        historyHandoff:
          !match && tracked
            ? handOffHistory(entries.current, historyOwner.current, index)
            : undefined,
      };
      latest.current = next;
      queue.startTransition(() => setCurrent(next));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [graph, queue.startTransition, setCurrent]);

  const update = useCallback(
    (path: string, replace: boolean) => {
      const previous = latest.current;
      const index = replace ? previous.index : previous.index + 1;
      const entry = { owner: historyOwner.current, index };
      const history = window.history;
      const match = matchBrowserSlot(graph, path, previous.match?.info.segments);
      const historyState = { id: browserSlotEntryId(entry.owner, index), [historyKey]: entry };
      const publicPath = toPublicPath(path);
      if (replace) {
        history.replaceState({ ...history.state, ...historyState }, '', publicPath);
      } else {
        history.pushState(historyState, '', publicPath);
        entries.current.length = index + 1;
      }
      entries.current[index] = path;
      const next = {
        path,
        index,
        match,
        historyHandoff: match ? undefined : handOffHistory(entries.current, entry.owner, index),
      };
      latest.current = next;
      setCurrent(next);
    },
    [graph, setCurrent]
  );

  // The imperative router only asks the container for readiness, history and setParams. Route
  // modules that consume the full navigation object are handled by the compatibility renderer.
  const navigation = useMemo(
    () =>
      ({
        isReady: () => true,
        canGoBack: () => latest.current.index > 0,
        getRootState: () => ({
          type: 'stack',
          index: latest.current.index,
          routes: [],
        }),
        setParams: (params: UnknownInputParams) => {
          const { match } = latest.current;
          if (!match) return;
          const template = '/' + match.info.segments.join('/');
          // The matcher has already decoded these values. The public hooks decode route info
          // again for compatibility, so their values cannot round-trip the address bar.
          let currentParams = {};
          for (const frame of match.frames) {
            currentParams = { ...currentParams, ...frame.params };
          }
          update(
            resolveHrefWithRepeatedParams({
              pathname: template,
              params: { ...currentParams, ...params },
            }),
            true
          );
        },
      }) as NonNullable<ContextType<typeof NavigationContainerRefContext>>,
    [update]
  );

  useLayoutEffect(() => {
    if (!pending.length) return;
    const process = () => {
      for (const intent of pending) {
        const previous = latest.current;
        if (intent.type === 'NAVIGATE_TO_HREF') {
          const { href, options } = intent.payload;
          if (shouldLinkExternally(href)) {
            if (options.event === 'REPLACE') window.location.replace(href);
            continue;
          }

          const resolved = resolveHrefStringWithSegments(href, previous.match?.info, options);
          const path = resolved.startsWith('/')
            ? resolved
            : new URL(resolved, window.location.href).href;
          const localPath = path.startsWith('/') ? path : pathFromLocation(path);
          if (options.event === 'PRELOAD') {
            const match = matchBrowserSlot(graph, localPath, previous.match?.info.segments);
            if (match) {
              for (const { node, loader } of match.frames) {
                void Promise.resolve(readModule(context, node.contextKey))
                  .then(() => {
                    if (loader) {
                      return readLoaderData(
                        loaderContext,
                        resolveLoaderPath(getContextKey(node.contextKey), match.info),
                        fetchLoader
                      );
                    }
                  })
                  .catch(() => {});
              }
            } else {
              void import('../ExpoRoot');
            }
            continue;
          }
          const previousIndex =
            options.event === 'POP_TO' || options.event === 'NAVIGATE'
              ? entries.current.lastIndexOf(localPath, previous.index)
              : -1;
          if (previousIndex >= 0) {
            if (previousIndex < previous.index) window.history.go(previousIndex - previous.index);
          } else if (options.event === 'PUSH' || localPath !== previous.path) {
            update(localPath, options.event === 'REPLACE' || options.event === 'POP_TO');
          }
        } else if (intent.type === 'ACTION') {
          const { action } = intent.payload;
          let distance = 0;
          if (action.type === 'GO_BACK') distance = 1;
          if (action.type === 'POP') distance = (action.payload as { count: number }).count;
          if (action.type === 'POP_TO_TOP') distance = previous.index;
          if (distance > 0 && previous.index > 0) {
            window.history.go(-Math.min(distance, previous.index));
          }
        }
        if (!latest.current.match) break;
      }
      queue.dequeue(pending);
    };
    const canTransition = pending.every((intent) => intent.inTransition !== false);
    const useTransition =
      queue.transitionMode !== 'never' &&
      (queue.transitionMode === 'always' ||
        pending.every(
          (intent) =>
            intent.type === 'NAVIGATE_TO_HREF' && intent.payload.options.event === 'PRELOAD'
        ));
    if (canTransition && useTransition) queue.startTransition(process);
    else process();
  }, [context, graph, loaderContext, pending, queue, update]);

  const outlet = frames.reduceRight<ReactNode>(
    (child, frame) => (
      <RouteFrame
        key={
          frame.node.type === 'layout' ? frame.node.route : `${frame.node.route}:${current.index}`
        }
        frame={frame}
        info={info}
        context={context}
        outlet={child}
      />
    ),
    null
  );
  const Shell = current.match.nativeHost ? NativeShell : DomShell;
  return (
    <LinkPreviewContextProvider>
      <Shell>
        <NavigationContainerRefContext value={navigation}>
          <ImperativeRoutingQueueBridge queue={queue} />
          <NavigationFocusedRouteStateContext value={state}>
            <RouteInfoProvider value={info}>
              <CanGoBackContext value={current.index > 0}>
                <CanDismissContext value={current.index > 0}>
                  <IsFocusedContext value={true}>{outlet}</IsFocusedContext>
                </CanDismissContext>
              </CanGoBackContext>
            </RouteInfoProvider>
          </NavigationFocusedRouteStateContext>
        </NavigationContainerRefContext>
      </Shell>
    </LinkPreviewContextProvider>
  );
}
