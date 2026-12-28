import { isRecordEqual } from '../isRecordEqual';

it('distinguishes an undefined value from a missing key', () => {
  expect(isRecordEqual({ a: undefined }, { b: 1 })).toBe(false);
});
