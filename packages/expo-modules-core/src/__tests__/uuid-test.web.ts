import uuid from 'expo-modules-core/src/uuid';

describe('expo-modules-core/src/uuid', () => {
  it('generates a version 4 UUID with the web implementation', () => {
    expect(uuid.v4()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });
});
