import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { BottomSheet } from '..';
import { findNativeViewProps } from '../../../__mocks__/expo';

jest.mock('expo');

describe('BottomSheet on Android', () => {
  it('skips the partially expanded state when snapPoints is omitted', async () => {
    await render(
      <BottomSheet isPresented onDismiss={() => {}}>
        <Text>Content</Text>
      </BottomSheet>
    );

    expect(findNativeViewProps('ModalBottomSheetView')?.skipPartiallyExpanded).toBe(true);
  });

  it('applies seedColor to the palette of its own Host', async () => {
    await render(
      <BottomSheet isPresented onDismiss={() => {}} seedColor="#386A20">
        <Text>Content</Text>
      </BottomSheet>
    );

    expect(findNativeViewProps('HostView')?.seedColor).toBe('#386A20');
  });
});
