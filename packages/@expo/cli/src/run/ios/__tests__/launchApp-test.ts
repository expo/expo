import { vol } from 'memfs';

import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { SimulatorLogStreamer } from '../../../start/platforms/ios/simctlLogging';
import type { DevServerManager } from '../../../start/server/DevServerManager';
import { waitForReusedDevServerAsync } from '../../waitForReusedDevServer';
import { getAppDeltaDirectory, installOnDeviceAsync } from '../appleDevice/installOnDeviceAsync';
import { launchAppAsync } from '../launchApp';

jest.mock('../../../log');

jest.mock('../../../utils/env', () => ({
  env: {
    CI: false,
  },
}));

jest.mock('../../waitForReusedDevServer', () => ({
  waitForReusedDevServerAsync: jest.fn(async () => {}),
}));

const mockInstallAppAsync = jest.fn();
jest.mock('../../../start/platforms/ios/AppleDeviceManager', () => ({
  AppleDeviceManager: {
    resolveAsync: async () => ({
      installAppAsync: mockInstallAppAsync,
      device: {},
    }),
  },
}));

jest.mock('../../../start/platforms/ios/simctlLogging', () => ({
  SimulatorLogStreamer: {
    getStreamer: jest.fn(() => ({ attachAsync: jest.fn() })),
  },
}));

jest.mock('../appleDevice/installOnDeviceAsync', () => ({
  getAppDeltaDirectory: jest.fn(() => '/mock_delta'),
  installOnDeviceAsync: jest.fn(async () => ''),
}));

const mockPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
  <key>CFBundleIdentifier</key>
  <string>dev.bacon.myapp</string>
  </dict>
</plist>`;

function getMockDevServerManager() {
  return {
    startAsync: jest.fn(),
    getDefaultDevServer: jest.fn(() => ({
      openCustomRuntimeAsync: jest.fn(),
    })),
  } as unknown as DevServerManager;
}

describe(launchAppAsync, () => {
  afterEach(() => {
    vol.reset();
    jest.clearAllMocks();
  });

  it(`waits for a reused dev server between installing and opening the app`, async () => {
    vol.fromJSON({ ...rnFixture, '/path/to/app.ipa/Info.plist': mockPlist }, '/');
    const steps: string[] = [];
    mockInstallAppAsync.mockImplementationOnce(async () => steps.push('install'));
    jest.mocked(waitForReusedDevServerAsync).mockImplementationOnce(async () => {
      steps.push('wait');
    });
    const openCustomRuntimeAsync = jest.fn(async () => steps.push('open'));
    const manager = {
      getDefaultDevServer: jest.fn(() => ({ openCustomRuntimeAsync })),
    } as unknown as DevServerManager;

    await launchAppAsync('/path/to/app.ipa', manager, {
      device: {
        name: 'simulator',
        udid: '123',
        osType: 'iOS',
      },
      isSimulator: true,
      shouldStartBundler: false,
      reusedDevServerPort: 8081,
    });

    expect(waitForReusedDevServerAsync).toHaveBeenCalledWith(8081);
    expect(steps).toEqual(['install', 'wait', 'open']);
  });

  it(`runs ios on simulator`, async () => {
    vol.fromJSON({ ...rnFixture, '/path/to/app.ipa/Info.plist': mockPlist }, '/');

    await launchAppAsync('/path/to/app.ipa', getMockDevServerManager(), {
      device: {
        name: 'simulator',
        udid: '123',
        osType: 'iOS',
      },
      isSimulator: true,
      shouldStartBundler: true,
    });

    expect(SimulatorLogStreamer.getStreamer).toHaveBeenCalled();
    expect(waitForReusedDevServerAsync).not.toHaveBeenCalled();

    expect(installOnDeviceAsync).not.toHaveBeenCalled();
    expect(getAppDeltaDirectory).not.toHaveBeenCalled();
  });
  it(`does not streams logs on simulator if the dev server is skipped`, async () => {
    vol.fromJSON({ ...rnFixture, '/path/to/app.ipa/Info.plist': mockPlist }, '/');
    await launchAppAsync('/path/to/app.ipa', getMockDevServerManager(), {
      device: {
        name: 'simulator',
        udid: '123',
        osType: 'iOS',
      },
      isSimulator: true,
      shouldStartBundler: false,
    });

    expect(SimulatorLogStreamer.getStreamer).not.toHaveBeenCalled();
    expect(installOnDeviceAsync).not.toHaveBeenCalled();
    expect(getAppDeltaDirectory).not.toHaveBeenCalled();
  });

  it(`runs ios on device`, async () => {
    vol.fromJSON({ ...rnFixture, '/path/to/app.ipa/Info.plist': mockPlist }, '/');

    await launchAppAsync('/path/to/app.ipa', getMockDevServerManager(), {
      device: {
        name: "Evan's phone",
        udid: '00008101-001964A22629003A',
        osType: 'iOS',
      },
      isSimulator: false,
      shouldStartBundler: true,
    });

    expect(SimulatorLogStreamer.getStreamer).not.toHaveBeenCalled();

    expect(installOnDeviceAsync).toHaveBeenCalled();
    expect(getAppDeltaDirectory).toHaveBeenCalled();
  });
});
