import { screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../../hooks';
import { renderRouter } from '../../testing-library';
import { SupportingPane } from '../index';

let warn: jest.SpyInstance;

beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

function Supporting() {
  return <Text testID="supporting">{useLocalSearchParams().id}</Text>;
}

// `useWarnOnce` warns once per test file, so this test must render `SupportingPane` first.
it('shows only the focused route and warns once on iOS', async () => {
  await renderRouter(
    {
      _layout: () => <SupportingPane />,
      index: () => <Text testID="main">Main</Text>,
      '[id]': Supporting,
    },
    { initialUrl: '/42' }
  );

  expect(screen.getByTestId('supporting')).toHaveTextContent('42');
  expect(screen.queryByTestId('main')).toBeNull();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    'SupportingPane shows two panes only on Android. On this platform it shows one route at a time. Add a way back to the main route in the supporting route, for example a nested Stack or a link.'
  );
});

it('throws when the layout has no anchor and no index route', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});

  await expect(
    renderRouter(
      {
        _layout: () => <SupportingPane />,
        '[id]': Supporting,
      },
      { initialUrl: '/7' }
    )
  ).rejects.toThrow(
    'SupportingPane could not find its main route, because the layout has no `index` route and no `unstable_settings.anchor`. Add an `index` route for the main pane, or set `unstable_settings.anchor` to the main route.'
  );
  error.mockRestore();
});
