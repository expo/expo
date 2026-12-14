import { toVltCommands, withVltCommands } from './vltCommands';

describe(toVltCommands, () => {
  it('maps npm and npx commands to vlt', () => {
    expect(
      toVltCommands([
        '# Install',
        '$ npm install --global eas-cli && eas login',
        '$ npm install --save-dev tsx',
        '$ npm run build -- --watch',
        '$ npm start -- --reset-cache',
        '$ npm init',
        '$ npm create expo -t tabs my-app',
        '$ npx create-expo-app@latest my-app --template blank',
        '$ APP_VARIANT=development npx expo run:ios',
        '$ npx expo whoami || npx expo login',
        '$ cd my-app',
        '',
      ])
    ).toEqual([
      '# Install',
      '$ vlt install --global eas-cli && eas login',
      '$ vlt install --save-dev tsx',
      '$ vlt run build -- --watch',
      '$ vlt run start -- --reset-cache',
      '$ vlt init',
      '$ vlt create expo -- -t tabs my-app',
      '$ vlx create-expo-app@latest my-app -- --template blank',
      '$ APP_VARIANT=development vlx expo run:ios',
      '$ vlx expo whoami || vlx expo login',
      '$ cd my-app',
      '',
    ]);
  });

  it('returns undefined when an npm command has no vlt equivalent', () => {
    expect(toVltCommands(['$ npm why react-native'])).toBeUndefined();
  });
});

describe(withVltCommands, () => {
  it('keeps plain command arrays and snippets without npm unchanged', () => {
    const plain = ['$ npx expo start'];
    const yarnOnly = { yarn: ['$ yarn add expo'] };
    expect(withVltCommands(plain)).toBe(plain);
    expect(withVltCommands(yarnOnly)).toBe(yarnOnly);
  });
});
