import { render } from '@testing-library/react-native';
import { View } from 'react-native';

import { findNativeViewProps } from '../../../__mocks__/expo';
import { MenuView } from '../MenuView.ios';

jest.mock('expo', () => jest.requireActual('../../../__mocks__/expo'));

const actions = [{ id: 'rename', title: 'Rename' }];

it('labels the button that opens the menu', async () => {
  await render(
    <MenuView actions={actions} accessibilityLabel="Options" accessibilityHint="Opens the menu">
      <View />
    </MenuView>
  );

  expect(findNativeViewProps('MenuView')?.modifiers).toEqual([
    { $type: 'accessibilityLabel', label: 'Options' },
    { $type: 'accessibilityHint', hint: 'Opens the menu' },
  ]);
});

it('passes no modifiers to the menu without a label', async () => {
  await render(
    <MenuView actions={actions}>
      <View />
    </MenuView>
  );

  expect(findNativeViewProps('MenuView')?.modifiers).toBeUndefined();
});
