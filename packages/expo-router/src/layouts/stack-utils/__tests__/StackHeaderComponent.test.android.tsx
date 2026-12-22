import { appendStackHeaderPropsToOptions } from '../StackHeaderComponent';

it('leaves header transparency unset when only blurEffect is set', () => {
  const result = appendStackHeaderPropsToOptions({}, { blurEffect: 'regular' });
  expect(result.headerTransparent).toBeUndefined();
});
