/** @jest-environment jsdom */

import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ExpoRoot, router } from '../../exports';
import { getMockContext } from '../../testing-library/mock-config';

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  jest.restoreAllMocks();
});

it('renders accessible headings and actionable anchors on the default 404', async () => {
  window.history.replaceState(null, '', '/missing/leaf');

  render(
    <ExpoRoot
      context={getMockContext({
        index: () => <h1>Home</h1>,
        _sitemap: () => <h1>App sitemap</h1>,
      })}
      location="/missing/leaf"
    />
  );

  expect(screen.getByRole('heading', { name: 'Unmatched Route', level: 1 })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Page could not be found.', level: 2 })).toBeVisible();
  expect(screen.getByRole('link', { name: 'yourscheme:///missing/leaf' })).toHaveAttribute(
    'href',
    '/missing/leaf'
  );
  const sitemap = screen.getByRole('link', { name: 'Sitemap' });
  expect(sitemap).toHaveAttribute('href', '/_sitemap');

  await act(async () => {
    fireEvent.click(sitemap);
  });
  expect(screen.getByRole('heading', { name: 'App sitemap' })).toBeVisible();
});

it('links to the requested URL after pushing the default 404', async () => {
  render(<ExpoRoot context={getMockContext({ index: () => <h1>Home</h1> })} location="/" />);

  await act(() => router.push('/missing/a%2Fb'));

  expect(screen.getByRole('link', { name: 'yourscheme:///missing/a%2Fb' })).toHaveAttribute(
    'href',
    '/missing/a%2Fb'
  );
});
