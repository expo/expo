/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { View } from 'react-native';

import { ExpoRoot } from '../../ExpoRoot';
import { getMockContext } from '../../testing-library/mock-config';
import { SplitView } from '../split-view';

// The react-native-screens 4 shape: the main entry has no `Stack`.
jest.mock('react-native-screens', () => ({
  ...jest.requireActual('react-native-screens'),
  Stack: undefined,
}));

it('renders the child route in a Slot with react-native-screens 4', () => {
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';
  const context = getMockContext({
    'split-view/_layout': () => (
      <SplitView>
        <SplitView.Column />
        <SplitView.Content />
      </SplitView>
    ),
    'split-view/index': () => <View testID="index" />,
  });
  render(<ExpoRoot context={context} location="/split-view" />);

  expect(screen.getByTestId('index').closest('[style*="display: none"]')).toBeNull();
});
