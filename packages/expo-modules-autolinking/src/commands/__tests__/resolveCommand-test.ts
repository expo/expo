import commander from 'commander';
import { vol } from 'memfs';

import { findModulesAsync } from '../../autolinking/findModules';
import { resolveModulesAsync } from '../../autolinking/resolveModules';
import { PodfilePropertiesError } from '../../platforms/apple/podfileProperties';
import { resolveCommand } from '../resolveCommand';

jest.mock('../../autolinking/findModules');
jest.mock('../../autolinking/resolveModules', () => ({
  ...jest.requireActual('../../autolinking/resolveModules'),
  resolveModulesAsync: jest.fn(),
}));

function runResolve(...args: string[]) {
  const cli = new commander.Command().exitOverride() as commander.CommanderStatic;
  resolveCommand(cli);
  return cli.parseAsync(['resolve', '--project-root', '/app/ios', '--json', ...args], {
    from: 'user',
  });
}

beforeEach(() => {
  jest.mocked(findModulesAsync).mockResolvedValue({});
  jest.mocked(resolveModulesAsync).mockResolvedValue([]);
  vol.fromJSON({
    '/app/package.json': '{"name": "app"}',
    '/app/ios/Podfile.properties.json': '{"apple.extraPods": "[{ name }]"}',
  });
});

afterEach(() => {
  vol.reset();
});

describe('resolve --strict-podfile-properties', () => {
  it('rejects a broken apple.extraPods value when the flag is given', async () => {
    await expect(runResolve('--strict-podfile-properties')).rejects.toThrow(PodfilePropertiesError);
  });
});
