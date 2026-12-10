/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';

import { ExpoRoot } from '../ExpoRoot';
import { NativeTabs } from '../native-tabs';
import { getMockContext } from '../testing-library/mock-config';

it('emits tabPress when the selected tab is pressed again', () => {
  const onTabPress = jest.fn();
  window.history.replaceState(null, '', '/');
  render(
    <ExpoRoot
      context={getMockContext({
        _layout: () => (
          <NativeTabs>
            <NativeTabs.Trigger name="index" listeners={{ tabPress: onTabPress }} />
            <NativeTabs.Trigger name="library" />
          </NativeTabs>
        ),
        index: () => <h1>Home</h1>,
        library: () => <h1>Library</h1>,
      })}
      location="/"
    />
  );

  fireEvent.mouseDown(screen.getByRole('tab', { name: 'index' }), { button: 0 });

  expect(onTabPress).toHaveBeenCalledTimes(1);
});
