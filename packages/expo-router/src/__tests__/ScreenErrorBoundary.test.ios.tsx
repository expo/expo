import { screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { ErrorBoundaryProps } from '../exports';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

function ThrowingRoute(): never {
  throw new Error('Expected route error');
}

function boundary(testID: string) {
  return function Boundary({ error }: ErrorBoundaryProps) {
    return <Text testID={testID}>{error.message}</Text>;
  };
}

it('uses the navigator boundary before the layout boundary', async () => {
  const LayoutBoundary = boundary('layout-boundary');
  const NavigatorBoundary = boundary('navigator-boundary');

  await renderRouter({
    _layout: {
      default: () => <Stack unstable_screenErrorBoundary={NavigatorBoundary} />,
      unstable_settings: { screenErrorBoundary: LayoutBoundary },
    },
    index: ThrowingRoute,
  });

  expect(screen.getByTestId('navigator-boundary')).toBeOnTheScreen();
  expect(screen.queryByTestId('layout-boundary')).toBeNull();
});

it('uses the route boundary before navigator and layout boundaries', async () => {
  const LayoutBoundary = boundary('layout-boundary');
  const NavigatorBoundary = boundary('navigator-boundary');
  const RouteBoundary = boundary('route-boundary');

  await renderRouter({
    _layout: {
      default: () => <Stack unstable_screenErrorBoundary={NavigatorBoundary} />,
      unstable_settings: { screenErrorBoundary: LayoutBoundary },
    },
    index: {
      default: ThrowingRoute,
      ErrorBoundary: RouteBoundary,
    },
  });

  expect(screen.getByTestId('route-boundary')).toBeOnTheScreen();
  expect(screen.queryByTestId('navigator-boundary')).toBeNull();
  expect(screen.queryByTestId('layout-boundary')).toBeNull();
});
