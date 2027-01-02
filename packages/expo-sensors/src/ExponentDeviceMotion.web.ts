import { NativeModule, registerWebModule } from 'expo';

import {
  assertSensorEventEnabledAsync,
  getPermissionsAsync,
  isSensorEnabledAsync,
  requestPermissionsAsync,
} from './utils/isSensorEnabledAsync.web';

const eventName = 'devicemotion';

type DeviceMotionEvents = {
  deviceMotionDidUpdate: (measurement: {
    acceleration: DeviceMotionEventAcceleration | null;
    accelerationIncludingGravity: DeviceMotionEventAcceleration | null;
    timestamp: number;
    interval: number;
    rotationRate: DeviceMotionEventRotationRate | null;
    orientation: number;
  }) => void;
};

class ExponentDeviceMotion extends NativeModule<DeviceMotionEvents> {
  /**
   * Gravity on the planet this module supports (currently just Earth) represented as m/s^2.
   */
  get Gravity(): number {
    return 9.80665;
  }
  async isAvailableAsync(): Promise<boolean> {
    if (typeof DeviceMotionEvent === 'undefined') {
      return false;
    }
    return await isSensorEnabledAsync(eventName);
  }
  _handleMotion = (motion: DeviceMotionEvent) => {
    // TODO: Bacon: Can rotation be calculated?
    this.emit('deviceMotionDidUpdate', {
      acceleration: motion.acceleration,
      accelerationIncludingGravity: motion.accelerationIncludingGravity,
      timestamp: motion.timeStamp / 1000,
      interval: motion.interval,
      rotationRate: motion.rotationRate,
      orientation: window.orientation,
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

export default registerWebModule(ExponentDeviceMotion, 'ExponentDeviceMotion');
