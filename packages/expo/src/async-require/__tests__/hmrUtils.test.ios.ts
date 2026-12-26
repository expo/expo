import { processColor, TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';

import {
  hideAgentBanner,
  hideLoading,
  showAgentBanner,
  showDisconnectedBanner,
  showLoading,
} from '../hmrUtils';

jest.mock('react-native/unstable-internals-do-not-use', () => ({
  DevLoadingView: { showMessage: jest.fn() },
}));

jest.mock('../../environment/ExpoGo', () => ({
  isRunningInExpoGo: () => false,
}));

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

test.each([
  [undefined, 'Agent is making changes…'],
  ['Claude', 'Claude is making changes…'],
])('shows the agent banner in purple for agent %s', (agent, message) => {
  showAgentBanner(agent);

  expect(devLoadingView.showMessage).toHaveBeenCalledWith(
    message,
    processColor('#ffffff'),
    processColor('#6d28d9'),
    false
  );
});

test('keeps the agent banner until Fast Refresh resumes', () => {
  showAgentBanner();
  hideLoading();
  expect(devLoadingView.hide).not.toHaveBeenCalled();

  hideAgentBanner();
  expect(devLoadingView.hide).toHaveBeenCalledTimes(1);
});

test('keeps a Fast Refresh message that took the place of the agent banner', () => {
  showAgentBanner();
  showLoading('Refreshing...', 'refresh');
  hideAgentBanner();
  expect(devLoadingView.hide).not.toHaveBeenCalled();

  hideLoading();
  expect(devLoadingView.hide).toHaveBeenCalledTimes(1);
});

test('keeps the disconnected banner when the agent banner is hidden after it', () => {
  showAgentBanner();
  showDisconnectedBanner();
  hideAgentBanner();

  expect(devLoadingView.hide).not.toHaveBeenCalled();
});
