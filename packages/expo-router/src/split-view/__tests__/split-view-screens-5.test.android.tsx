import { Text } from 'react-native';

import { renderRouter, screen } from '../../testing-library';
import { SplitView } from '../split-view';

// react-native-screens 5 exports `Stack` from the main entry.
jest.mock('react-native-screens', () => ({
  ...jest.requireActual('react-native-screens'),
  Stack: jest.requireActual('react-native-screens/experimental').Stack,
}));

it('renders the child route in a Slot with react-native-screens 5', async () => {
  await renderRouter(
    {
      'split-view/_layout': () => (
        <SplitView>
          <SplitView.Column />
          <SplitView.Content />
        </SplitView>
      ),
      'split-view/index': () => <Text>Index</Text>,
    },
    { initialUrl: '/split-view' }
  );

  expect(screen.getByText('Index')).toBeVisible();
});
