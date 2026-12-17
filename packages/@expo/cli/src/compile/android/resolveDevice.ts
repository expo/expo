import { getAttachedDevicesAsync, getDeviceABIsAsync } from '../../start/platforms/android/adb';
import { formatAdbDeviceError } from '../../start/platforms/android/adbDiagnostics';
import { CommandError } from '../../utils/errors';

const SUPPORTED_ABIS = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];

export async function resolveDeviceArchitectureAsync(query: string): Promise<string> {
  const devices = await getAttachedDevicesAsync();
  const bySerial = devices.find((device) => device.pid === query);
  const byName = devices.filter((device) => device.name === query);
  const device = bySerial ?? byName[0];
  const list = (items: typeof devices) =>
    items.map((item) => `  ${item.name} (${item.pid}, ${item.type})`);
  if (!device) {
    throw new CommandError(
      'BAD_ARGS',
      [
        `No connected Android device or emulator matched "${query}" by serial or name.`,
        ...(devices.length
          ? [
              'Available devices:',
              ...list(devices),
              'Pass a device serial from `adb devices` or a name from the list above to --device.',
            ]
          : ['Start the device or emulator first, then build again.']),
      ].join('\n')
    );
  }
  if (!bySerial && byName.length > 1) {
    throw new CommandError(
      'BAD_ARGS',
      [
        `Several connected devices are named "${query}". Pass one of their serials to --device:`,
        ...list(byName),
      ].join('\n')
    );
  }
  if (!device.isAuthorized) {
    throw new CommandError(
      'BAD_ARGS',
      formatAdbDeviceError(
        new Error(`${device.name} (${device.pid}) isn't ready, adb reports it as ${device.state}.`),
        device
      )
    );
  }
  const abis = await getDeviceABIsAsync(device);
  const abi = abis.find((value) => SUPPORTED_ABIS.includes(value));
  if (!abi) {
    throw new CommandError(
      'BAD_ARGS',
      `${device.name} (${device.pid}) reports no ABI that React Native builds for (${abis.join(', ')}).`
    );
  }
  return abi;
}
