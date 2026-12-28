/** @jest-environment jsdom */

import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Constants from 'expo-constants';

import { ExpoRoot } from '../../exports';
import { getMockContext } from '../../testing-library/mock-config';

jest.mock('expo-constants', () => {
  const actual: typeof import('expo-constants') = jest.requireActual('expo-constants');
  return {
    ...actual,
    __esModule: true,
    default: Object.create(actual.default, {
      expoConfig: {
        configurable: true,
        get: () => actual.default.expoConfig,
      },
    }),
  };
});

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  jest.restoreAllMocks();
});

it('renders a browser anchor that opens the listed route', async () => {
  window.history.replaceState(null, '', '/_sitemap');
  render(
    <ExpoRoot
      context={getMockContext({
        index: () => <h1>Home</h1>,
        about: () => <h1>About page</h1>,
      })}
      location="/_sitemap"
    />
  );

  const link = screen.getByRole('link', { name: './about.js' });
  expect(link).toBeVisible();
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/about');

  await act(async () => {
    fireEvent.click(link);
  });

  expect(screen.getByRole('heading', { name: 'About page' })).toBeVisible();
  expect(window.location.pathname).toBe('/about');
});

it('renders a redirect source as a browser anchor that opens its destination', async () => {
  jest.spyOn(Constants, 'expoConfig', 'get').mockReturnValue({
    name: 'Test',
    slug: 'test',
    extra: { router: { redirects: [{ source: '/old', destination: '/about' }] } },
  });
  window.history.replaceState(null, '', '/_sitemap');
  render(
    <ExpoRoot
      context={getMockContext({
        index: () => <h1>Home</h1>,
        about: () => <h1>About page</h1>,
      })}
      location="/_sitemap"
    />
  );

  const link = screen.getByRole('link', { name: './old.js' });
  expect(link).toBeVisible();
  expect(link.tagName).toBe('A');
  expect(link).toHaveAttribute('href', '/old');
  expect(within(link).getByText('Generated')).toBeVisible();

  await act(async () => {
    fireEvent.click(link);
  });

  expect(screen.getByRole('heading', { name: 'About page' })).toBeVisible();
  expect(window.location.pathname).toBe('/about');
});
