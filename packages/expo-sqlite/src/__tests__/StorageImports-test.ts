jest.mock('../ExpoSQLite', () => require('../__mocks__/ExpoSQLite'));

describe('SQLiteStorage barrel import isolation', () => {
  it('avoids the package barrel so kv-store and localStorage do not load hooks or WebConfiguration', () => {
    try {
      jest.isolateModules(() => {
        jest.doMock('../index', () => {
          throw new Error('Storage should not import the package barrel (../index)');
        });
        jest.doMock('../hooks', () => {
          throw new Error('Storage should not transitively load ../hooks');
        });
        jest.doMock('../WebConfiguration', () => {
          throw new Error('Storage should not transitively load ../WebConfiguration');
        });

        expect(() => require('../Storage')).not.toThrow();
      });
    } finally {
      jest.dontMock('../index');
      jest.dontMock('../hooks');
      jest.dontMock('../WebConfiguration');
    }
  });
});
