/**
 * @jest-environment jsdom
 */
import { convertAutoFocusJSONToNative } from '../WebCapabilityUtils';

describe(convertAutoFocusJSONToNative, () => {
  it('maps default autofocus="off" to continuous focus mode', () => {
    expect(convertAutoFocusJSONToNative('off')).toBe('continuous');
    expect(convertAutoFocusJSONToNative('auto')).toBe('continuous');
    expect(convertAutoFocusJSONToNative('continuous')).toBe('continuous');
  });

  it('maps autofocus="on" to single-shot focus mode', () => {
    expect(convertAutoFocusJSONToNative('on')).toBe('single-shot');
    expect(convertAutoFocusJSONToNative('singleShot')).toBe('single-shot');
  });

  it('returns undefined for unknown values', () => {
    expect(convertAutoFocusJSONToNative('unknown')).toBeUndefined();
  });
});
