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
import {
  matchBrowserSlot,
  matchCompiledBrowserRoute,
  type BrowserSlotMatch,
} from './browser-slot-match';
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
type BrowserSlotRootProps = Omit<ExpoRootProps, 'compiledRouteGraph' | 'reuseRoutingQueue'> & {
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

function withoutHash(path: string) {
  return path.split('#', 1)[0]!;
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
      <RoutingQueueProvider>
        {graph && current.match ? (
          <BrowserNavigation
            graph={graph}
            context={context}
            current={{ ...current, match: current.match }}
            setCurrent={setCurrent}
          />
        ) : (
          <Suspense fallback={null}>
            <LegacyRoot
              {...props}
              context={context}
              compiledRouteGraph={graph}
              location={current.path}
              browserHistoryHandoff={current.historyHandoff}
              reuseRoutingQueue
            />
          </Suspense>
        )}
      </RoutingQueueProvider>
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
      const previous = latest.current;
      const publicPath = browserPath();
      const previousPublicPath = toPublicPath(previous.path);
      const newHashEntry =
        event.state == null &&
        publicPath !== previousPublicPath &&
        withoutHash(publicPath) === withoutHash(previousPublicPath);
      const index = tracked ? entry.index : newHashEntry ? previous.index + 1 : 0;
      const path = tracked
        ? entries.current[index]!
        : newHashEntry
          ? withoutHash(previous.path) + window.location.hash
          : publicPath;
      const match = matchBrowserSlot(graph, path);
      if (!tracked && match) {
        if (newHashEntry) {
          entries.current.splice(index, entries.current.length - index, path);
        } else {
          historyOwner.current = Math.random().toString(36).slice(2);
          entries.current = [path];
        }
        const owner = historyOwner.current;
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
    (path: string, replace: boolean, destination?: BrowserSlotMatch | null) => {
      const previous = latest.current;
      const index = replace ? previous.index : previous.index + 1;
      const entry = { owner: historyOwner.current, index };
      const history = window.history;
      const match =
        destination === undefined
          ? matchBrowserSlot(graph, path, previous.match?.info.segments)
          : destination;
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
          stale: false,
          key: 'browser-slot',
          index: latest.current.index,
          routeNames: [],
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
      }) as unknown as NonNullable<ContextType<typeof NavigationContainerRefContext>>,
    [update]
  );

  useLayoutEffect(() => {
    if (!pending.length) return;
    const process = () => {
      for (const [offset, intent] of pending.entries()) {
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
            const match = matchCompiledBrowserRoute(
              graph,
              localPath,
              previous.match?.info.segments
            );
            if (
              !match ||
              match.frames.some(({ node }) =>
                node.type === 'layout'
                  ? !graph.browserSlot?.layouts.includes(node.contextKey)
                  : !graph.browserSlot?.pages[node.contextKey]
              )
            ) {
              void import('../ExpoRoot').catch(() => {});
            }
            for (const { node, loader } of match?.frames ?? []) {
              if (node.generated) continue;
              void Promise.resolve()
                .then(() => readModule(context, node.contextKey))
                .then(() => {
                  if (loader && match) {
                    return readLoaderData(
                      loaderContext,
                      resolveLoaderPath(getContextKey(node.contextKey), match.info),
                      fetchLoader
                    );
                  }
                })
                .catch(() => {});
            }
            continue;
          }
          // Stack-specific options need the full reducer and the routes that preceded this visit.
          if (options.dangerouslySingular || options.withAnchor) {
            const next = {
              ...previous,
              match: null,
              historyHandoff: {
                ...handOffHistory(entries.current, historyOwner.current, previous.index),
                restoreStack: true,
              },
            };
            latest.current = next;
            setCurrent(next);
            queue.dequeue(pending.slice(0, offset));
            return;
          }
          const destination = matchBrowserSlot(graph, localPath, previous.match?.info.segments);
          if (
            options.event === 'NAVIGATE' &&
            destination &&
            previous.match &&
            destination.info.pathname === previous.match.info.pathname &&
            destination.frames.at(-1)?.node === previous.match.frames.at(-1)?.node
          ) {
            if (localPath !== previous.path) update(localPath, true, destination);
            continue;
          }
          const previousIndex =
            options.event === 'POP_TO' || options.event === 'NAVIGATE'
              ? entries.current.lastIndexOf(localPath, previous.index)
              : -1;
          if (previousIndex >= 0) {
            if (previousIndex < previous.index) window.history.go(previousIndex - previous.index);
          } else if (options.event === 'PUSH' || localPath !== previous.path) {
            update(
              localPath,
              options.event === 'REPLACE' || options.event === 'POP_TO',
              destination
            );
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
        if (!latest.current.match) {
          queue.dequeue(pending.slice(0, offset + 1));
          return;
        }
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
      <NavigationContainerRefContext value={navigation}>
        <ImperativeRoutingQueueBridge queue={queue} />
        <Suspense fallback={null}>
          <Shell>
            <NavigationFocusedRouteStateContext value={state}>
              <RouteInfoProvider value={info}>
                <CanGoBackContext value={current.index > 0}>
                  <CanDismissContext value={current.index > 0}>
                    <IsFocusedContext value={true}>{outlet}</IsFocusedContext>
                  </CanDismissContext>
                </CanGoBackContext>
              </RouteInfoProvider>
            </NavigationFocusedRouteStateContext>
          </Shell>
        </Suspense>
      </NavigationContainerRefContext>
    </LinkPreviewContextProvider>
  );
}
