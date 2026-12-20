import type { Device } from '../../start/platforms/ios/simctl';
import { getDevicesAsync } from '../../start/platforms/ios/simctl';
import { CommandError } from '../../utils/errors';

export async function resolveSimulatorAsync(query: string): Promise<Device> {
  const simulators = (await getDevicesAsync()).filter(
    (device) => device.isAvailable && device.osType === 'iOS'
  );
  const search = query.toLowerCase();
  const byUdid = simulators.find((device) => device.udid.toLowerCase() === search);
  if (byUdid) {
    return byUdid;
  }
  const byName = simulators.filter((device) => device.name.toLowerCase() === search);
  const [match] = byName;
  if (match && byName.length === 1) {
    return match;
  }
  const list = (byName.length ? byName : simulators)
    .map((device) => `  ${device.name} (${device.osVersion}) ${device.udid}`)
    .join('\n');
  throw new CommandError(
    'BAD_ARGS',
    byName.length
      ? `Several simulators are named "${query}". Pass one of their UDIDs to --device:\n${list}`
      : `No simulator UDID or name matching "${query}". Pass one of these to --device:\n${list}`
  );
}
