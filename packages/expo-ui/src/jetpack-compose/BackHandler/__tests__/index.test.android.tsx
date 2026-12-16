import { fireEvent, render } from '@testing-library/react-native';

import { BackHandler } from '..';

jest.mock('expo', () => ({
  requireNativeView: () => require('react-native').View,
}));

it('restores the enabled default when the prop is removed', async () => {
  const onBack = jest.fn();
  const view = await render(<BackHandler enabled={false} onBack={onBack} />);
  expect(view.root).toHaveProp('enabled', false);

  await view.rerender(<BackHandler onBack={onBack} />);
  expect(view.root).toHaveProp('enabled', true);
});

it('calls the latest onBack without passing the native event', async () => {
  const initial = jest.fn();
  const onBack = jest.fn();
  const view = await render(<BackHandler onBack={initial} />);
  await view.rerender(<BackHandler onBack={onBack} />);

  await fireEvent(view.root!, 'back', { nativeEvent: {} });

  expect(initial).not.toHaveBeenCalled();
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(onBack).toHaveBeenCalledWith();
});
