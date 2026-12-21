import { render } from '@testing-library/react-native';

import { useNativeState, type ObservableState } from '../State';

// The package's `src/__mocks__/expo.ts` replaces `expo` in its tests. These tests check the mocks that
// jest-expo gives the apps, so they use the real `expo`.
jest.unmock('expo');

async function renderState(initialValue: number): Promise<ObservableState<number>> {
  let state: ObservableState<number> | undefined;
  function Component() {
    state = useNativeState(initialValue);
    return null;
  }
  await render(<Component />);
  return state!;
}

function expectToKeepValue(state: ObservableState<number>) {
  expect(state.value).toBe(1);
  state.set(2);
  expect(state.get()).toBe(2);
  state.value = 3;
  expect(state.value).toBe(3);
  expect(state.get()).toBe(3);
}

describe(useNativeState, () => {
  it('keeps the value that JavaScript sets', async () => {
    expectToKeepValue(await renderState(1));
  });

  it('leaves the value out of snapshots of the state', async () => {
    expect(Object.keys(await renderState(1))).toEqual([]);
  });

  it('keeps the value after jest.resetAllMocks()', async () => {
    jest.resetAllMocks();

    expectToKeepValue(await renderState(1));
  });
});
