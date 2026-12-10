import { validate } from '../index';

it('formats each validation error on one line', () => {
  expect(() =>
    validate(
      {
        title: 'test config plugin',
        type: 'object',
        properties: { flag: { anyOf: [{ type: 'boolean' }, { type: 'string' }] } },
      },
      { flag: null }
    )
  ).toThrow(
    new Error(
      'Invalid options object. test config plugin options object does not match the defined schema.\n' +
        ' - options.flag (anyOf): No schema matched anyOf type\n' +
        ' - options.flag (type): Expected type boolean, got null\n' +
        ' - options.flag (type): Expected type string, got null'
    )
  );
});
