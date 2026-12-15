import { View, type ViewProps } from 'react-native';
import type { TabsHostProps, TabsScreenProps } from 'react-native-screens';

const screens: typeof import('react-native-screens') = jest.requireActual('react-native-screens');

const Tabs = {
  ...screens.Tabs,
  Host: jest.fn(({ children, ios }: TabsHostProps) => (
    <View testID="native-tabs-host">
      {children}
      <View testID="regular-accessory">{ios?.bottomAccessory?.('regular')}</View>
      <View testID="inline-accessory">{ios?.bottomAccessory?.('inline')}</View>
    </View>
  )),
  Screen: jest.fn(
    ({
      children,
      pointerEvents,
      screenKey,
    }: TabsScreenProps & Pick<ViewProps, 'pointerEvents'>) => (
      <View
        testID={`native-tab:${screenKey}`}
        accessibilityElementsHidden={pointerEvents === 'none'}>
        {children}
      </View>
    )
  ),
};

module.exports = { ...screens, Tabs };
