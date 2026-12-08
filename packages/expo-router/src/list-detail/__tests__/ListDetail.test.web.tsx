/** @jest-environment jsdom */

import { act } from '@testing-library/react-native';

import { router } from '../../imperative-api';
import { renderRouter, screen } from '../../testing-library';
import { ListDetail } from '../index';

it('replaces the browser entry when another detail is selected, so browser Back returns to the list', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const pushState = jest.spyOn(window.history, 'pushState');
  const replaceState = jest.spyOn(window.history, 'replaceState');
  const result = await renderRouter({
    _layout: () => <ListDetail />,
    index: () => null,
    '[id]': () => null,
  });

  try {
    await act(() => router.push('/1'));
    await act(() => router.navigate('/2'));

    expect(screen).toHavePathname('/2');
    expect(pushState.mock.calls.map(([, , path]) => path)).toEqual(['/1']);
    expect(replaceState.mock.calls.map(([, , path]) => path)).toEqual(['/', '/2']);
  } finally {
    await result.unmount();
    jest.useRealTimers();
    pushState.mockRestore();
    replaceState.mockRestore();
    jest.mocked(console.warn).mockRestore();
  }
});
