import * as process from 'node:process';

import { env, envIsWebcontainer } from '../env';

jest.mock('node:process', () => jest.requireActual('node:process'));

describe('CI', () => {
  afterEach(() => {
    delete process.env.CI;
  });

  it('only treats 1 and true as CI', () => {
    for (const [value, expected] of [
      ['1', true],
      ['TRUE', true],
      ['yes', false],
      ['', false],
    ] as const) {
      process.env.CI = value;
      expect(env.CI).toBe(expected);
    }
  });
});

describe('REACT_NATIVE_PACKAGER_HOSTNAME', () => {
  const originalHostname = process.env.REACT_NATIVE_PACKAGER_HOSTNAME;

  afterEach(() => {
    if (originalHostname === undefined) {
      delete process.env.REACT_NATIVE_PACKAGER_HOSTNAME;
    } else {
      process.env.REACT_NATIVE_PACKAGER_HOSTNAME = originalHostname;
    }
  });

  it.each([
    [undefined, null],
    ['', null],
    ['   ', null],
    ['example.test', 'example.test'],
    ['  example.test  ', 'example.test'],
  ])('normalizes %p to %p', (value, expected) => {
    if (value === undefined) {
      delete process.env.REACT_NATIVE_PACKAGER_HOSTNAME;
    } else {
      process.env.REACT_NATIVE_PACKAGER_HOSTNAME = value;
    }
    expect(env.REACT_NATIVE_PACKAGER_HOSTNAME).toBe(expected);
  });
});

describe(envIsWebcontainer, () => {
  it('returns false without running in stackblitz', () => {
    expect(envIsWebcontainer()).toBe(false);
  });

  it('returns true when running in stackblitz', () => {
    process.env.SHELL = '/bin/jsh';
    // @ts-expect-error
    process.versions.webcontainer = '1.33.7';

    expect(envIsWebcontainer()).toBe(true);
  });
});
