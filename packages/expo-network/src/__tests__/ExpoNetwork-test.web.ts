/**
 * @jest-environment jsdom
 */
import ExpoNetwork from '../ExpoNetwork';
import { NetworkStateType } from '../Network.types';

function setConnection(connection: object | undefined) {
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });
}

afterEach(() => {
  setConnection(undefined);
});

it('returns the connection type from navigator.connection', async () => {
  setConnection(Object.assign(new EventTarget(), { type: 'wifi' }));
  await expect(ExpoNetwork.getNetworkStateAsync()).resolves.toMatchObject({
    type: NetworkStateType.WIFI,
    isConnected: true,
  });
});

it('sends an event when navigator.connection changes', () => {
  const connection = Object.assign(new EventTarget(), { type: 'wifi' });
  setConnection(connection);
  const listener = jest.fn();
  const subscription = ExpoNetwork.addListener('onNetworkStateChanged', listener);

  connection.type = 'cellular';
  connection.dispatchEvent(new Event('change'));
  expect(listener).toHaveBeenCalledWith(
    expect.objectContaining({ type: NetworkStateType.CELLULAR })
  );

  subscription.remove();
  connection.dispatchEvent(new Event('change'));
  expect(listener).toHaveBeenCalledTimes(1);
});
