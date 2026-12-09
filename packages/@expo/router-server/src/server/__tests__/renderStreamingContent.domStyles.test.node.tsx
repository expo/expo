import { ctx } from 'expo-router/_ctx';
import { getRoutes } from 'expo-router/build/getRoutes';
import {
  compileRouteGraph,
  type CompiledRouteGraph,
} from 'expo-router/build/internal/compiled-routing';
import { parse } from 'node-html-parser';
import type { ComponentType, PropsWithChildren } from 'react';

import { getStreamingContent } from '../renderStreamingContent';

let mockGraph: CompiledRouteGraph;
let mockCustomDocument = false;
const mockBrowserRoot = jest.fn();

jest.mock('expo-router/_ctx', () => {
  const routes = {
    './_layout.tsx': { default: () => null },
    './index.tsx': { default: () => null },
    './native.tsx': { default: () => null },
  };
  return {
    ctx: Object.assign((key: keyof typeof routes) => routes[key], {
      keys: () => Object.keys(routes),
      resolve: (key: string) => key,
      id: 'test-routes',
    }),
  };
});

jest.mock('expo-router/_ctx-html', () => ({
  ctx: Object.assign(
    () => ({
      default: function CustomDocument({ children }: PropsWithChildren) {
        const { useServerDocumentContext } = require('expo-router/html');
        const { headNodes, bodyNodes } = useServerDocumentContext();
        return (
          <html>
            <head>{headNodes}</head>
            <body>
              {children}
              {bodyNodes}
            </body>
          </html>
        );
      },
    }),
    { keys: () => (mockCustomDocument ? ['./+html.tsx'] : []) }
  ),
}));

jest.mock('expo-router/internal/compiled-route-data', () => ({
  get compiledRouteGraph() {
    return mockGraph;
  },
}));

jest.mock('expo-router/internal/browser-root', () => ({
  BrowserRoot(props: { wrapper: ComponentType<PropsWithChildren>; initialRouteMatch?: unknown }) {
    mockBrowserRoot(props.initialRouteMatch);
    const { wrapper: Wrapper } = props;
    return (
      <Wrapper>
        <main>Ticket</main>
      </Wrapper>
    );
  },
}));

beforeAll(() => {
  const root = getRoutes(ctx, { platform: 'web', skipGenerated: true })!;
  mockGraph = {
    ...compileRouteGraph(root, { sitemap: false, notFound: false }),
    browserSlot: {
      layouts: ['./_layout.tsx'],
      pages: {
        './index.tsx': { loader: false },
        './native.tsx': { loader: false, nativeHost: true },
      },
    },
  };
});

afterEach(() => {
  mockCustomDocument = false;
  mockBrowserRoot.mockClear();
});

it('uses the compact reset on a matched DOM-only Slot route', async () => {
  const html = parse(
    await getStreamingContent(new URL('http://localhost/'), {
      route: { file: './index.tsx', page: '/' },
      output: 'static',
    })
  );
  expect(html.querySelector('style#expo-dom-reset')?.textContent).toContain('body{margin:0}');
  expect(html.querySelector('style#react-native-stylesheet')).toBeNull();
  expect(html.querySelector('div#root main')?.textContent).toBe('Ticket');
  expect(mockBrowserRoot).toHaveBeenCalledWith(
    expect.objectContaining({ info: expect.objectContaining({ pathname: '/' }) })
  );
});

it('retains the React Native Web stylesheet on a Slot route with native components', async () => {
  const html = parse(
    await getStreamingContent(new URL('http://localhost/native'), {
      route: { file: './native.tsx', page: '/native' },
      output: 'static',
    })
  );
  expect(html.querySelector('style#react-native-stylesheet')).not.toBeNull();
  expect(html.querySelector('style#expo-dom-reset')).toBeNull();
});

it('reuses a null match for the compatibility router', async () => {
  await getStreamingContent(new URL('http://localhost/unmatched'), {
    route: { file: './+not-found.tsx', page: '/+not-found', generated: true },
    output: 'static',
  });
  expect(mockBrowserRoot).toHaveBeenCalledWith(null);
});

it('retains the React Native Web stylesheet for a custom document', async () => {
  mockCustomDocument = true;
  const html = parse(
    await getStreamingContent(new URL('http://localhost/'), {
      route: { file: './index.tsx', page: '/' },
      output: 'static',
    })
  );
  expect(html.querySelector('style#react-native-stylesheet')).not.toBeNull();
  expect(html.querySelector('style#expo-dom-reset')).toBeNull();
  expect(mockBrowserRoot).toHaveBeenCalledWith(undefined);
});
