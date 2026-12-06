import { requireOptionalNativeModule } from 'expo-modules-core';
import { DevLoadingView } from 'react-native/unstable-internals-do-not-use';

import { isRunningInExpoGo } from '../../environment/ExpoGo';
import { hideAgentBanner, hideLoading, showAgentBanner, showLoading } from '../hmrUtils';

jest.mock('expo-modules-core', () => ({
  ...jest.requireActual('expo-modules-core'),
  requireOptionalNativeModule: jest.fn(),
}));

jest.mock('react-native/unstable-internals-do-not-use', () => ({
  DevLoadingView: { showMessage: jest.fn(), hide: jest.fn() },
}));

jest.mock('../../environment/ExpoGo', () => ({
  isRunningInExpoGo: jest.fn(() => false),
}));

const devBanner = { show: jest.fn(), hide: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(requireOptionalNativeModule).mockReturnValue(devBanner);
  jest.mocked(isRunningInExpoGo).mockReturnValue(false);
});

test('shows and hides the Fast Refresh message in the dev banner', () => {
  showLoading('Refreshing...', 'refresh');
  hideLoading();

  expect(requireOptionalNativeModule).toHaveBeenCalledWith('ExpoDevBanner');
  expect(devBanner.show).toHaveBeenCalledWith('Refreshing...', '#ffffff', '#1065af');
  expect(devBanner.hide).toHaveBeenCalled();
  expect(DevLoadingView.showMessage).not.toHaveBeenCalled();
  expect(DevLoadingView.hide).not.toHaveBeenCalled();
});

test.each([
  ['in Expo Go', () => jest.mocked(isRunningInExpoGo).mockReturnValue(true)],
  [
    'without the dev banner module',
    () => jest.mocked(requireOptionalNativeModule).mockReturnValue(null),
  ],
])("uses React Native's loading view %s", (_name, arrange) => {
  arrange();

  showLoading('Refreshing...', 'refresh');
  hideLoading();

  expect(DevLoadingView.showMessage).toHaveBeenCalledWith('Refreshing...', 'refresh');
  expect(DevLoadingView.hide).toHaveBeenCalled();
  expect(devBanner.show).not.toHaveBeenCalled();
});

test('keeps the agent banner until Fast Refresh resumes', () => {
  showAgentBanner();
  hideLoading();
  expect(devBanner.hide).not.toHaveBeenCalled();

  hideAgentBanner();
  expect(devBanner.hide).toHaveBeenCalledTimes(1);
});

test('keeps a Fast Refresh message that took the place of the agent banner', () => {
  showAgentBanner();
  showLoading('Refreshing...', 'refresh');
  hideAgentBanner();
  expect(devBanner.hide).not.toHaveBeenCalled();

  hideLoading();
  expect(devBanner.hide).toHaveBeenCalledTimes(1);
});
