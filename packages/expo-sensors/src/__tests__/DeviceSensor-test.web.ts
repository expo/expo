import { Accelerometer, DeviceMotion, Gyroscope } from '..';

const motion = {
  acceleration: { x: 1, y: 2, z: 3 },
  accelerationIncludingGravity: { x: 4, y: 5, z: 6 },
  rotationRate: { alpha: 7, beta: 8, gamma: 9 },
  interval: 16,
};

function dispatchWindowEvent(eventName: string, properties: object) {
  window.dispatchEvent(Object.assign(new Event(eventName), properties));
}

// Without a DOM, the web sensors have no events to observe.
(typeof window === 'undefined' ? describe.skip : describe).each([
  {
    name: 'Accelerometer',
    sensor: Accelerometer,
    eventName: 'deviceorientation',
    properties: { alpha: 180, beta: 90, gamma: 0 },
    measurement: { x: 0, y: Math.PI / 2, z: Math.PI },
  },
  {
    name: 'Gyroscope',
    sensor: Gyroscope,
    eventName: 'devicemotion',
    properties: motion,
    measurement: { x: 4, y: 5, z: 6 },
  },
  {
    name: 'DeviceMotion',
    sensor: DeviceMotion,
    eventName: 'devicemotion',
    properties: motion,
    measurement: {
      acceleration: motion.acceleration,
      rotationRate: motion.rotationRate,
      interval: 16,
    },
  },
])('$name', ({ sensor, eventName, properties, measurement }) => {
  it('calls a listener for each browser event until the subscription is removed', () => {
    const listener = jest.fn();
    const subscription = sensor.addListener(listener);
    expect(sensor.getListenerCount()).toBe(1);

    dispatchWindowEvent(eventName, properties);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining(measurement));

    subscription.remove();
    expect(sensor.hasListeners()).toBe(false);
    dispatchWindowEvent(eventName, properties);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('removes all listeners', () => {
    const listener = jest.fn();
    sensor.addListener(listener);
    sensor.addListener(listener);

    sensor.removeAllListeners();
    dispatchWindowEvent(eventName, properties);

    expect(sensor.getListenerCount()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });
});
