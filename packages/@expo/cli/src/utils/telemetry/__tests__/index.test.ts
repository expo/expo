import { getTelemetry } from '..';

jest.mock('../../../api/user/user');

beforeEach(() => {
  setEnv('EXPO_NO_TELEMETRY', undefined);
  setEnv('DO_NOT_TRACK', undefined);
});
afterEach(() => resetEnv());

it('returns telemetry with detached strategy by default', () => {
  jest.isolateModules(() => {
    const { getTelemetry } = require('../') as typeof import('../');
    expect(getTelemetry()?.strategy).toBe('detached');
  });
});

it('returns non-detached client when `env.EXPO_NO_TELEMETRY_DETACH` is true', () => {
  setEnv('EXPO_NO_TELEMETRY_DETACH', 'true');
  jest.isolateModules(() => {
    const { getTelemetry } = require('../') as typeof import('../');
    expect(getTelemetry()?.strategy).toBe('instant');
  });
});

it('returns singleton client', () => {
  expect(getTelemetry()).toBe(getTelemetry());
});

it('returns `null` when `env.EXPO_NO_TELEMETRY` is true', () => {
  setEnv('EXPO_NO_TELEMETRY', 'true');
  expect(getTelemetry()).toBeNull();
});

it('returns `null` only when `DO_NOT_TRACK` is `1`', () => {
  setEnv('DO_NOT_TRACK', '1');
  expect(getTelemetry()).toBeNull();

  setEnv('DO_NOT_TRACK', '0');
  expect(getTelemetry()).not.toBeNull();

  setEnv('DO_NOT_TRACK', 'yes');
  expect(getTelemetry()).not.toBeNull();
});

it('returns `null` when `env.EXPO_OFFLINE` is true', () => {
  setEnv('EXPO_OFFLINE', 'true');
  expect(getTelemetry()).toBeNull();
});

const envOriginal: Record<string, string | undefined> = {};

function setEnv(key: string, value?: string) {
  if (!(key in envOriginal)) {
    envOriginal[key] = process.env[key];
  }

  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

function resetEnv() {
  for (const key in envOriginal) {
    if (envOriginal[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = envOriginal[key];
    }

    delete envOriginal[key];
  }
}
