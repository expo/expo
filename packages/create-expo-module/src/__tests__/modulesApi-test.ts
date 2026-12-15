import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { getModulesApiV2Dir, resolveModulesApi, resolveModulesApiByPlatform } from '../modulesApi';
import { UserError } from '../utils/errors';

describe(resolveModulesApi, () => {
  let templatePath: string;
  let log: jest.SpyInstance;

  beforeEach(() => {
    templatePath = fs.mkdtempSync(path.join(os.tmpdir(), 'create-expo-module-template-'));
    fs.mkdirSync(getModulesApiV2Dir(templatePath), { recursive: true });
    log = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    fs.rmSync(templatePath, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  it.each([
    ['an unknown SDK', null],
    ['a supported SDK', 59],
  ])('defaults to v2 in %s', (_label, sdkVersion) => {
    expect(resolveModulesApi(undefined, templatePath, sdkVersion)).toBe('v2');
    expect(log).not.toHaveBeenCalled();
  });

  it('uses v1 when requested, even when v2 is supported', () => {
    expect(resolveModulesApi('v1', templatePath, 59)).toBe('v1');
  });

  it('falls back to v1 in an SDK older than 59', () => {
    expect(resolveModulesApi(undefined, templatePath, 58)).toBe('v1');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Expo SDK 58'));
  });

  it('falls back to v1 with a template that has no Expo Modules API 2.0 files', () => {
    fs.rmSync(getModulesApiV2Dir(templatePath), { recursive: true });
    expect(resolveModulesApi(undefined, templatePath, null)).toBe('v1');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('module template'));
  });

  it('throws when v2 is requested in an SDK older than 59', () => {
    expect(() => resolveModulesApi('v2', templatePath, 58)).toThrow('--modules-api v1');
  });

  it('throws when v2 is requested with a template that has no Expo Modules API 2.0 files', () => {
    fs.rmSync(getModulesApiV2Dir(templatePath), { recursive: true });
    expect(() => resolveModulesApi('v2', templatePath, 59)).toThrow(UserError);
  });
});

describe(resolveModulesApiByPlatform, () => {
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses the Module DSL on Android for view events, and warns about it', () => {
    expect(
      resolveModulesApiByPlatform('v2', ['Function', 'View', 'ViewEvent'], ['apple', 'android'])
    ).toEqual({ apple: 'v2', android: 'v1' });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('ViewEvent on Android'));
  });

  it('uses the Module DSL on Apple platforms for SwiftUI views', () => {
    expect(
      resolveModulesApiByPlatform('v2', ['SwiftUIView', 'ComposeView'], ['apple', 'android'])
    ).toEqual({ apple: 'v1', android: 'v1' });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('SwiftUIView on Apple platforms'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('ComposeView on Android'));
  });

  it('warns only about the platforms whose code is generated', () => {
    expect(resolveModulesApiByPlatform('v2', ['View', 'ViewEvent'], ['apple', 'web'])).toEqual({
      apple: 'v2',
      android: 'v1',
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('keeps the Module DSL without warnings', () => {
    expect(resolveModulesApiByPlatform('v1', ['ViewEvent'], ['android'])).toEqual({
      apple: 'v1',
      android: 'v1',
    });
    expect(log).not.toHaveBeenCalled();
  });
});
