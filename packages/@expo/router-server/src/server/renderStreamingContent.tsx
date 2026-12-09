/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
// NOTE(@hassankhan): disable when this file is its own entrypoint
// import '@expo/metro-runtime';

import * as Font from 'expo-font/build/server';
import { ctx } from 'expo-router/_ctx';
import Head from 'expo-router/head';
import { BrowserRoot } from 'expo-router/internal/browser-root';
import { matchBrowserSlot } from 'expo-router/internal/browser-slot-match';
import { compiledRouteGraph } from 'expo-router/internal/compiled-route-data';
import { ServerDocument } from 'expo-router/internal/server';
import {
  getRouteInfoForMatchedRoute,
  InnerRoot,
  registerStaticRootComponent,
} from 'expo-router/internal/static';
import { normalizeCssAssets, type AssetInfo, type MatchedRoute } from 'expo-server/private';
import React, { type ReactNode } from 'react';
import ReactDOMServer from 'react-dom/server';

import { getRootComponent } from '../static/getRootComponent';
import { DomStyleReset } from '../static/html';
import { createDebug } from '../utils/debug';
import {
  createFaviconAsNode,
  createInjectedCssAsNodes,
  createInjectedFontsAsNodes,
  createInjectedScriptAsNodes,
  getBootstrapContents,
} from '../utils/react';
import { isCrawler } from './isCrawler';

const debug = createDebug('expo:router:server:renderStreamingContent');

function resetReactNavigationContexts() {
  // https://github.com/expo/router/discussions/588
  // https://github.com/react-navigation/react-navigation/blob/9fe34b445fcb86e5666f61e144007d7540f014fa/packages/elements/src/getNamedContext.tsx#LL3C1-L4C1

  // React Navigation is storing providers in a global, this is fine for the first static render
  // but subsequent static renders of Stack or Tabs will cause React to throw a warning. To prevent this warning, we'll reset the globals before rendering.
  const contexts = '__react_navigation__elements_contexts';
  (globalThis as any)[contexts] = new Map<string, React.Context<any>>();
}

// NOTE(@hassankhan): Keep in sync with `expo-server/src/manifest.ts`
export type GetStreamingContentOptions = {
  loader?: {
    data?: any;
    /** Unique key for the route. Derived from the route's contextKey */
    key: string;
  };
  metadata?: {
    headNodes: ReactNode[];
  } | null;
  request?: Request;
  /** The route the server matched for `location`. */
  route: MatchedRoute;
  /** The params the server captured for `route`. */
  params?: Record<string, string | string[]>;
  /** Assets for hydration bundles and development-only inline CSS. */
  assets?: AssetInfo;
  /** Sets the output mode when exporting. */
  output?: 'static' | 'server';
  hydrate?: boolean;
};

function prepareRenderContext(location: URL, options: GetStreamingContentOptions) {
  const headContext: { helmet?: any } = {};
  const { Root, custom } = getRootComponent();
  const graph = compiledRouteGraph?.browserSlot ? compiledRouteGraph : undefined;
  const initialRouteMatch =
    !custom && graph
      ? matchBrowserSlot(graph, location.pathname + location.search + location.hash)
      : undefined;
  const { pathname, params, searchParams } = getRouteInfoForMatchedRoute(
    options.route,
    options.params ?? {},
    location
  );

  const {
    // NOTE: The `element` that's returned adds two extra Views and
    // the seemingly unused `RootTagContext.Provider`.
    element,
    getStyleElement,
  } = registerStaticRootComponent(BrowserRoot, {
    compiledRouteGraph: graph,
    initialRouteMatch,
    location,
    context: ctx,
    wrapper: ({ children }: React.ComponentProps<any>) => (
      <Root pathname={pathname} params={params}>
        <div id="root">{children}</div>
      </Root>
    ),
  });

  resetReactNavigationContexts();

  const search = searchParams.toString();
  const loaderKey = options.loader ? options.loader.key + (search ? `?${search}` : '') : null;

  const loadedData = loaderKey
    ? {
        [loaderKey]: options.loader?.data ?? null,
      }
    : null;

  const styleNode =
    initialRouteMatch && !initialRouteMatch.nativeHost ? (
      <DomStyleReset key="expo-dom-reset" />
    ) : (
      getStyleElement({ key: 'rnw-style-element' })
    );

  return { headContext, element, styleNode, loadedData };
}

function FontResources() {
  // NOTE(@hassankhan): runs once during the shell pass; fonts loaded inside late-resolving
  // Suspense boundaries register after this and won't be emitted.
  const descriptors = Font.getServerResourceDescriptors();
  debug(`Pushing fonts: (count: ${descriptors.length})`, descriptors);
  return createInjectedFontsAsNodes(descriptors);
}

/**
 * Renders the document using `renderToReadableStream`. Static output waits for Suspense
 * and returns HTML; server output returns a stream, waiting for Suspense for known crawlers.
 */
export function getStreamingContent(
  location: URL,
  options: GetStreamingContentOptions & { output: 'static' }
): Promise<string>;
export function getStreamingContent(
  location: URL,
  options: GetStreamingContentOptions & { output?: 'server' }
): Promise<ReadableStream<Uint8Array>>;
export async function getStreamingContent(
  location: URL,
  options: GetStreamingContentOptions
): Promise<string | ReadableStream<Uint8Array>> {
  return Font.withServerContext(async () => {
    const { headContext, element, styleNode, loadedData } = prepareRenderContext(location, options);

    const { headNodes: cssNodes } = createInjectedCssAsNodes(normalizeCssAssets(options.assets));
    const faviconNode = options.assets?.favicon
      ? createFaviconAsNode(options.assets?.favicon)
      : undefined;

    const { headNodes: headJsNodes, bodyNodes: bodyJsNodes } = createInjectedScriptAsNodes(
      options.assets?.js ?? []
    );

    const serverDocumentData = {
      headNodes: [
        ...(options.metadata?.headNodes ?? []),
        faviconNode,
        styleNode,
        ...(cssNodes ?? []),
        ...(headJsNodes ?? []),
      ].filter(Boolean),
      // NOTE(@hassankhan): React's bootstrapScripts emits async scripts, but Metro chunks must
      // execute in asset order so the runtime initializes before dependent chunks.
      bodyNodes: [<FontResources key="font-resources" />, ...(bodyJsNodes ?? [])],
    };

    const isStatic = options.output === 'static';
    const renderErrors: unknown[] = [];
    const stream = await ReactDOMServer.renderToReadableStream(
      <ServerDocument data={serverDocumentData}>
        <Head.Provider context={headContext}>
          <InnerRoot loadedData={loadedData}>{element}</InnerRoot>
        </Head.Provider>
      </ServerDocument>,
      {
        progressiveChunkSize: Number.MAX_SAFE_INTEGER,
        bootstrapScriptContent:
          getBootstrapContents({
            hydrate: options.hydrate ?? true,
            loadedData,
          }) || undefined,
        signal: options.request?.signal,
        onError(error) {
          if (options.request?.signal.aborted) {
            return;
          }

          if (isStatic) {
            renderErrors.push(error);
          } else {
            console.error('SSR streaming render error:', error);
          }
        },
      }
    );
    if (isStatic || isCrawler(options.request?.headers.get('user-agent') ?? '')) {
      await stream.allReady;
    }
    if (isStatic) {
      if (renderErrors.length > 0) {
        throw renderErrors[0];
      }
      return new Response(stream).text();
    }
    return stream;
  });
}

export { resolveMetadata } from './metadata';
