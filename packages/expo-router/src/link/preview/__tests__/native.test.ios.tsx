import { render, screen } from '@testing-library/react-native';

jest.mock('expo', () => {
  const { View } = require('react-native');
  return {
    requireNativeView: (_moduleName: string, viewName: string) => (props: object) => (
      <View {...props} testID={viewName} />
    ),
  };
});

// React Native's global typings do not declare `RN$Bridgeless`.
const testGlobal = global as typeof globalThis & { RN$Bridgeless?: boolean };

// `native.tsx` creates its native views only on bridgeless iOS, when the module loads.
testGlobal.RN$Bridgeless = true;

afterAll(() => {
  delete testGlobal.RN$Bridgeless;
});

it('keeps the display contents zoom source wrapper out of hit tests with box-none pointer events', async () => {
  // `require` runs after `RN$Bridgeless` is set. It returns `any`, so the cast restores the module type.
  const { LinkZoomTransitionSource } = require('../native') as typeof import('../native');

  await render(<LinkZoomTransitionSource identifier="zoom-source" />);

  expect(screen.getByTestId('LinkZoomTransitionSource').props.pointerEvents).toBe('box-none');
});
