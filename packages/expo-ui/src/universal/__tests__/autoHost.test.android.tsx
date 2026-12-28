import { describeAutoHost } from './autoHostCases';

jest.mock('expo');
jest.mock('../../State', () => ({
  useNativeState: (value: unknown) => ({ value }),
  useWorkletProp: () => null,
  getStateId: () => undefined,
}));

describeAutoHost();
