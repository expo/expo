import { NativeModule, registerWebModule } from 'expo';

import type { AccelerometerMeasurement } from './Accelerometer';
import {
  assertSensorEventEnabledAsync,
  getPermissionsAsync,
  isSensorEnabledAsync,
  requestPermissionsAsync,
} from './utils/isSensorEnabledAsync.web';

const scalar = Math.PI / 180;
const eventName = 'deviceorientation';

type AccelerometerEvents = {
  accelerometerDidUpdate: (measurement: AccelerometerMeasurement) => void;
};

class ExponentAccelerometer extends NativeModule<AccelerometerEvents> {
  async isAvailableAsync(): Promise<boolean> {
    if (typeof DeviceOrientationEvent === 'undefined') {
      return false;
    }
    return await isSensorEnabledAsync(eventName);
  }
  _handleMotion = ({ alpha, beta, gamma, timeStamp }: DeviceOrientationEvent) => {
    // Abort if data is missing from the event
    if (alpha === null || beta === null || gamma === null) return;

    this.emit('accelerometerDidUpdate', {
      x: gamma * scalar,
      y: beta * scalar,
      z: alpha * scalar,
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

export default registerWebModule(ExponentAccelerometer, 'ExponentAccelerometer');
