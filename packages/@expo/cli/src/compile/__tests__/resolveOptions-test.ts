import fs from 'fs';
import { vol } from 'memfs';

import { resolveOptions, resolveOutputDir } from '../resolveOptions';

afterEach(() => vol.reset());

describe(resolveOptions, () => {
  it(`rejects an unknown --output-type`, () => {
    expect(() => resolveOptions('ios', { dev: true, 'output-type': 'exe' })).toThrow(
      'Invalid option: --output-type exe. Valid options are: app, ipa'
    );
  });

  it(`rejects an invalid --port`, () => {
    expect(() => resolveOptions('android', { dev: true, port: 'abc' })).toThrow(
      'Invalid option: --port abc. Use a port from 1 to 65535.'
    );
  });

  it(`rejects --port in production`, () => {
    expect(() => resolveOptions('android', { prod: true, port: '8090' })).toThrow(
      'The --port option only applies to development builds'
    );
  });

  it(`uses RCT_METRO_PORT when --port is omitted`, () => {
    process.env.RCT_METRO_PORT = '8090';
    try {
      expect(resolveOptions('ios', { dev: true }).port).toBe(8090);
    } finally {
      delete process.env.RCT_METRO_PORT;
    }
  });

  it(`resolves --arch to a list of unique ABIs`, () => {
    expect(resolveOptions('android', { dev: true, arch: 'x86_64, arm64-v8a,x86_64' })).toEqual({
      mode: 'development',
      outputDir: undefined,
      outputType: 'apk',
      buildCache: true,
      device: undefined,
      architectures: ['x86_64', 'arm64-v8a'],
    });
  });

  it(`builds every ABI without --arch`, () => {
    expect(resolveOptions('android', { dev: true })).not.toHaveProperty('architectures');
  });

  it.each(['x86_64,mips', ',', ''])(`rejects --arch %p`, (arch) => {
    expect(() => resolveOptions('android', { arch })).toThrow(
      `Invalid option: --arch ${arch}. Pass a comma-separated list of: armeabi-v7a, arm64-v8a, x86, x86_64`
    );
  });

  it(`rejects --arch for ios`, () => {
    expect(() => resolveOptions('ios', { dev: true, arch: 'arm64-v8a' })).toThrow(
      '--arch is only supported for Android. Use `npx expo compile:android --arch` instead.'
    );
  });
});

describe(resolveOutputDir, () => {
  it(`resolves a symlinked --output-dir to its real path`, () => {
    vol.fromJSON({ '/app/android/app/build/outputs/apk/debug/app-debug.apk': '' });
    vol.symlinkSync('/app/android/app/build/outputs/apk/debug', '/app/build');

    expect(resolveOutputDir('/app', 'build')).toBe('/app/android/app/build/outputs/apk/debug');
  });

  it(`rejects an --output-dir that can't be created`, () => {
    vol.fromJSON({ '/app/build': '' });

    expect(() => resolveOutputDir('/app', 'build/out')).toThrow(
      'Could not write to the output directory /app/build/out (ENOTDIR).'
    );
  });

  it(`rejects an --output-dir that can't be written to`, () => {
    jest.spyOn(fs, 'accessSync').mockImplementationOnce(() => {
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    });

    expect(() => resolveOutputDir('/app', 'build')).toThrow(
      'Could not write to the output directory /app/build (EACCES).'
    );
  });
});
