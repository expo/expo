import { NativeModule, registerWebModule } from 'expo';

import {
  assertSensorEventEnabledAsync,
  getPermissionsAsync,
  isSensorEnabledAsync,
  requestPermissionsAsync,
} from './utils/isSensorEnabledAsync.web';

const eventName = 'devicemotion';

type GyroscopeEvents = {
  gyroscopeDidUpdate: (measurement: {
    x: number | null;
    y: number | null;
    z: number | null;
    timestamp: number;
  }) => void;
};

class ExponentGyroscope extends NativeModule<GyroscopeEvents> {
  async isAvailableAsync(): Promise<boolean> {
    if (typeof DeviceMotionEvent === 'undefined') {
      return false;
    }
    return await isSensorEnabledAsync(eventName);
  }
  _handleMotion = ({
    accelerationIncludingGravity: acceleration,
    timeStamp,
  }: DeviceMotionEvent) => {
    // Abort if data is missing from the event
    if (acceleration === null) return;

    this.emit('gyroscopeDidUpdate', {
      x: acceleration.x,
      y: acceleration.y,
      z: acceleration.z,
      timestamp: timeStamp / 1000,
    });
  };
  getPermissionsAsync = getPermissionsAsync;
  requestPermissionsAsync = requestPermissionsAsync;
  startObserving() {
    assertSensorEventEnabledAsync(eventName);

    window.addEventListener(eventName, this._handleMotion);
  }
  stopObserving() {
    window.removeEventListener(eventName, this._handleMotion);
  }
}

export default registerWebModule(ExponentGyroscope, 'ExponentGyroscope');
