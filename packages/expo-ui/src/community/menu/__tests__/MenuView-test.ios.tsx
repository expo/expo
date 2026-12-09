import { render } from '@testing-library/react-native';
import { View } from 'react-native';

import { findNativeViewProps } from '../../../__mocks__/expo';
import { accessibilityLabel } from '../../../swift-ui/modifiers';
import { MenuView } from '../MenuView.ios';

jest.mock('expo', () => jest.requireActual('../../../__mocks__/expo'));

it('labels the SwiftUI menu of a tap trigger for VoiceOver', async () => {
  await render(
    <MenuView actions={[{ title: 'Share' }]} accessibilityLabel="Conversation actions">
      <View />
    </MenuView>
  );

  expect(findNativeViewProps('MenuView')?.modifiers).toEqual([
    accessibilityLabel('Conversation actions'),
  ]);
});
