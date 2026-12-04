/** @jest-environment jsdom */

import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import { ErrorBoundary as DefaultErrorBoundary, ExpoRoot } from '../../exports';
import { getMockContext } from '../../testing-library/mock-config';

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_ROUTER_IMPORT_MODE: 'sync' });
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('recovers through the built-in Retry control when clicked on web', async () => {
  const loadError = new Error('Catalog unavailable');
  let renderCatalog = (): ReactElement => {
    throw loadError;
  };

  render(
    <ExpoRoot
      context={getMockContext({
        index: {
          default: () => renderCatalog(),
          ErrorBoundary: DefaultErrorBoundary,
        },
      })}
    />
  );

  expect(screen.getByRole('heading', { name: 'Something went wrong', level: 1 })).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Error: Catalog unavailable', level: 2 })
  ).toBeVisible();
  expect(screen.getByText('Retry')).toBeVisible();

  renderCatalog = () => <p>Catalog loaded</p>;
  await act(async () => {
    fireEvent.click(screen.getByText('Retry'));
  });

  expect(screen.getByText('Catalog loaded')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Something went wrong' })).toBeNull();
  expect(screen.queryByText('Retry')).toBeNull();
});
