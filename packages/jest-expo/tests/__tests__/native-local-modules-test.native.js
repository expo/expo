const {
  getLocalDefinitionModule,
  getLocalDefinitionView,
  getLocalModule,
  getReplacedModule,
} = require('../__fixtures__/app-with-local-modules/modules/example/src');
const {
  View: LocalDefinitionView,
} = require('../__fixtures__/app-with-local-modules/modules/example/mocks/LocalDefinitionModule');

describe('mocks of the local modules of an app', () => {
  it('returns the module from the mocks/native file of the local module', () => {
    const localModule = getLocalModule();

    expect(localModule).toBeInstanceOf(globalThis.expo.NativeModule);
    expect(jest.isMockFunction(localModule.getSource)).toBe(true);
    expect(localModule.getSource()).toBe('local module');
    expect(getLocalModule()).toBe(localModule);
  });

  it('returns the module from the mock file with its name in the local module', () => {
    const localDefinitionModule = getLocalDefinitionModule();

    expect(jest.isMockFunction(localDefinitionModule.getSource)).toBe(true);
    expect(localDefinitionModule.getSource()).toBe('local module');
    expect(getLocalDefinitionView()).toBe(LocalDefinitionView);
  });

  it('uses the mocks of the app over the mocks of the local module', () => {
    expect(getReplacedModule().getSource()).toBe('app');
    expect(getLocalModule().getSource()).toBe('local module');
  });
});
