import { Text } from 'react-native';

import type { ErrorBoundaryProps } from '../../exports';
import { renderRouter, screen } from '../../testing-library';
import { SplitView } from '../split-view';

// The react-native-screens 4 shape: the main entry has no `Stack`.
jest.mock('react-native-screens', () => ({
  ...jest.requireActual('react-native-screens'),
  Stack: undefined,
}));

it('throws a route error when react-native-screens 5 is not installed', async () => {
  await renderRouter(
    {
      'split-view/_layout': {
        default: () => (
          <SplitView>
            <SplitView.Column />
            <SplitView.Content />
          </SplitView>
        ),
        ErrorBoundary: ({ error }: ErrorBoundaryProps) => (
          <Text testID="error-message">{error.message}</Text>
        ),
      },
      'split-view/index': () => <Text>Index</Text>,
    },
    { initialUrl: '/split-view' }
  );

  expect(screen.getByTestId('error-message')).toHaveTextContent(
    'SplitView requires react-native-screens 5. The installed version is older and does not have the Split and Stack integration. Install react-native-screens 5.0.0-beta.2 or newer.'
  );
  expect(screen.queryByText('Index')).toBeNull();
});
