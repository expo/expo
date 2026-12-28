import { transformSync } from '../transformSync';

it(`parses Flow mapped types with variance modifiers`, () => {
  const src = `/** @flow */
type Registry<T: {...}> = {
  -readonly [K in keyof T]?: Set<T[K]>,
};
export default 1;
`;

  const result = transformSync(
    src,
    {
      filename: 'EventEmitter.js',
      sourceType: 'module',
      babelrc: false,
      configFile: false,
      ast: true,
    },
    {}
  );

  expect(result?.ast?.program.body).toHaveLength(2);
});
