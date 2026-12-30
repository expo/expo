/** @jest-environment jsdom */

import { act, screen } from '@testing-library/react-native';
import { createElement, use } from 'react';

import { Slot } from '../../exports';
import { renderRouter } from '../../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

describe('SuspenseFallback', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a layout fallback while a leaf route suspends in sync mode on web', async () => {
    const item = Promise.withResolvers<string>();

    await renderRouter(
      {
        _layout: {
          default: () => (
            <>
              {createElement('Text', null, 'Root shell')}
              <Slot />
            </>
          ),
          SuspenseFallback: () => createElement('Text', null, 'Root loading'),
        },
        'shop/_layout': {
          default: () => (
            <>
              {createElement('Text', null, 'Shop shell')}
              <Slot />
            </>
          ),
          SuspenseFallback: () => createElement('Text', null, 'Shop loading'),
        },
        'shop/item': function Item() {
          return createElement('Text', null, use(item.promise));
        },
      },
      { initialUrl: '/shop/item' }
    );

    expect(screen.getByText('Root shell')).toBeVisible();
    expect(screen.getByText('Shop shell')).toBeVisible();
    expect(screen.getByText('Shop loading')).toBeVisible();
    expect(screen.queryByText('Root loading', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText('Item', { includeHiddenElements: true })).toBeNull();

    await act(() => item.resolve('Item'));

    expect(screen.getByText('Item')).toBeVisible();
    expect(screen.getByText('Root shell')).toBeVisible();
    expect(screen.getByText('Shop shell')).toBeVisible();
    expect(screen.queryByText('Shop loading', { includeHiddenElements: true })).toBeNull();
  });
});
