import type { ReactNode } from 'react';
import { Text } from 'react-native';

import type { ErrorBoundaryProps } from '../exports';
import { ExperimentalStack } from '../layouts/experimental-stack';
import { renderRouter, screen } from '../testing-library';

// The react-native-screens 4 shape: the main entry has no `Stack`, and the experimental entry has one.
jest.mock('react-native-screens', () => ({
  ...jest.requireActual('react-native-screens'),
  Stack: undefined,
}));

jest.mock('react-native-screens/experimental', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');

  return {
    ...jest.requireActual('react-native-screens/experimental'),
    Stack: {
      Host: ({ children }: { children?: ReactNode }) => <View>{children}</View>,
      Screen: ({ children }: { children?: ReactNode }) => <View>{children}</View>,
      HeaderConfig: () => null,
    },
  };
});

it('throws a route error when react-native-screens 5 is not installed', async () => {
  await renderRouter(
    {
      'experimental/_layout': {
        default: () => <ExperimentalStack />,
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text testID="error-message">{error.message}</Text>
        ),
      },
      'experimental/index': () => <Text>Index</Text>,
    },
    { initialUrl: '/experimental' }
  );

  expect(screen.getByTestId('error-message')).toHaveTextContent(
    'ExperimentalStack requires react-native-screens 5. The installed version is older and does not have the native stack that ExperimentalStack uses. Install react-native-screens 5.0.0-beta.2 or newer and rebuild the native app, or use Stack.'
  );
  expect(screen.queryByText('Index')).toBeNull();
});
