import { renderHook } from '@testing-library/react-native';
import { Text } from 'react-native';

import { NativeTabsBottomAccessory } from '../../common/elements';
import { useBottomAccessoryFunctionFromBottomAccessories } from '../bottomAccessory';

describe('useBottomAccessoryFunctionFromBottomAccessories', () => {
  it('returns undefined when given undefined', async () => {
    const { result } = await renderHook(() =>
      useBottomAccessoryFunctionFromBottomAccessories(undefined)
    );

    expect(result.current).toBeUndefined();
  });

  // Test memoization
  it('memoizes the result and only recalculates when accessory changes', async () => {
    const firstContent = <Text>First</Text>;
    const accessory = <NativeTabsBottomAccessory>{firstContent}</NativeTabsBottomAccessory>;

    const { result, rerender } = await renderHook(
      ({ acc }: { acc: typeof accessory }) => useBottomAccessoryFunctionFromBottomAccessories(acc),
      { initialProps: { acc: accessory } }
    );

    const firstResult = result.current;

    // Rerender with same accessory
    await rerender({ acc: accessory });
    expect(result.current).toBe(firstResult);

    // Rerender with different accessory
    const newAccessory = (
      <NativeTabsBottomAccessory>
        <Text>New</Text>
      </NativeTabsBottomAccessory>
    );
    await rerender({ acc: newAccessory });
    expect(result.current).not.toBe(firstResult);

    // Rerender with undefined
    // Intentionally passing undefined to test the hook behavior
    await rerender({ acc: undefined as unknown as typeof accessory });
    expect(result.current).toBeUndefined();
  });
});
