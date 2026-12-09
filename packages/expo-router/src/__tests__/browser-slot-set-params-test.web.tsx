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
  window.history.replaceState(null, '', '/tickets/one?filter=open&tag=a&tag=b#details');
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
  expect(window.location.search).toBe('?filter=edited&tag=a&tag=b');
  expect(window.location.hash).toBe('#details');
  expect(window.history.length).toBe(historyLength);
  expect(screen.getByText('["a","b"]').tagName).toBe('OUTPUT');

  await act(() => router.setParams({ id: 'two', tag: ['a,b', 2], filter: undefined }));
  expect(window.location.pathname).toBe('/tickets/two');
  expect(window.location.search).toBe('?tag=a%2Cb&tag=2');
  expect(screen.getByText('["a,b","2"]').tagName).toBe('OUTPUT');
});
