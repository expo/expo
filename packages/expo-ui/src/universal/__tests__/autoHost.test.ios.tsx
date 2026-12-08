import { render } from '@testing-library/react-native';

import { Icon, ListItem, Row } from '..';
import { describeAutoHost, hostCount, renderedNativeViewNames } from './autoHostCases';

jest.mock('expo');
jest.mock('../../State', () => ({
  useNativeState: (value: unknown) => ({ value }),
  useWorkletProp: () => null,
  getStateId: () => undefined,
}));

describeAutoHost();

it('renders universal ListItem accessories inside the row host', async () => {
  await render(
    <ListItem leading={<Icon name={{ ios: 'star', android: 1 }} />} trailing={<Row />}>
      Item
    </ListItem>
  );
  expect(hostCount()).toBe(1);
  const views = renderedNativeViewNames();
  expect(views[views.indexOf('RNHostView') + 1]).toBe('ImageView');
  expect(views[views.lastIndexOf('RNHostView') + 1]).toBe('HStackView');
});
