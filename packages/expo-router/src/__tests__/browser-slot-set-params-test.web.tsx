/** @jest-environment jsdom */

import { act, render, screen } from '@testing-library/react';

import { getRoutes } from '../getRoutes';
import { useGlobalSearchParams } from '../hooks/useGlobalSearchParams';
import { router } from '../imperative-api';
import { Slot } from '../internal/BrowserSlot';
import { BrowserRoot } from '../internal/BrowserSlotRoot';
import { compileRouteGraph } from '../internal/compiled-routing';
import { inMemoryContext } from '../testing-library/context-stubs';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it('preserves repeated search values when updating params on a compiled Slot route', async () => {
  const path = '/tickets/one?filter=open&tag=a%2520b&tag=b#details';
  window.history.replaceState(null, '', path);
  const context = inMemoryContext({
    _layout: () => <Slot />,
    'tickets/[id]': function Ticket() {
      return <output>{JSON.stringify(useGlobalSearchParams().tag)}</output>;
    },
  });
  const root = getRoutes(context, { platform: 'web', skipGenerated: true })!;
  const graph = compileRouteGraph(root, { sitemap: false, notFound: false });
  render(
    <BrowserRoot
      context={context}
      location={path}
      compiledRouteGraph={{
        ...graph,
        browserSlot: {
          layouts: ['./_layout.js'],
          pages: { './tickets/[id].js': { loader: false } },
        },
      }}
    />
  );

  const historyLength = window.history.length;
  await act(() => router.setParams({ filter: 'edited' }));
  expect(window.location.pathname).toBe('/tickets/one');
  expect(window.location.search).toBe('?filter=edited&tag=a%2520b&tag=b');
  expect(window.location.hash).toBe('#details');
  expect(window.history.length).toBe(historyLength);
  expect(screen.getByText('["a b","b"]').tagName).toBe('OUTPUT');

  await act(() => router.setParams({ id: 'two', tag: ['a,b', 2], filter: undefined }));
  expect(window.location.pathname).toBe('/tickets/two');
  expect(window.location.search).toBe('?tag=a%2Cb&tag=2');
  expect(screen.getByText('["a,b","2"]').tagName).toBe('OUTPUT');
});

it('replaces search params when navigating to the same compiled screen', async () => {
  const path = '/tickets/one?filter=open';
  window.history.replaceState(null, '', path);
  const context = inMemoryContext({
    _layout: () => <Slot />,
    'tickets/[id]': function Ticket() {
      return <output>{useGlobalSearchParams().filter}</output>;
    },
  });
  const root = getRoutes(context, { platform: 'web', skipGenerated: true })!;
  const graph = compileRouteGraph(root, { sitemap: false, notFound: false });
  render(
    <BrowserRoot
      context={context}
      location={path}
      compiledRouteGraph={{
        ...graph,
        browserSlot: {
          layouts: ['./_layout.js'],
          pages: { './tickets/[id].js': { loader: false } },
        },
      }}
    />
  );

  const historyLength = window.history.length;
  await act(() => router.navigate('/tickets/one?filter=done'));
  expect(screen.getByText('done').tagName).toBe('OUTPUT');
  expect(window.location.search).toBe('?filter=done');
  expect(window.history.length).toBe(historyLength);
  expect(router.canGoBack()).toBe(false);
});
