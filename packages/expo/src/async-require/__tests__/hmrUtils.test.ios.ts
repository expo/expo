import { processColor, TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';

import { hideLoading, showLoading } from '../hmrUtils';

const devLoadingView = { showMessage: jest.fn(), hide: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .spyOn(TurboModuleRegistry, 'get')
    .mockImplementation((name) =>
      name === 'DevLoadingView' ? (devLoadingView as unknown as TurboModule) : null
    );
});

test('shows the Fast Refresh message in the blue of the redesigned banner', () => {
  showLoading('Refreshing...', 'refresh');

  expect(devLoadingView.showMessage).toHaveBeenCalledWith(
    'Refreshing...',
    processColor('#ffffff'),
    processColor('#1065af'),
    false
  );
});

test('hides the message', () => {
  showLoading('Refreshing...', 'refresh');
  hideLoading();

  expect(devLoadingView.hide).toHaveBeenCalled();
});
