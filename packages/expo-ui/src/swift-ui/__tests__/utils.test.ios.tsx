import { render } from '@testing-library/react-native';

import { findNativeViewProps, requireOptionalNative } from '../../__mocks__/expo';
import { ContextMenu } from '../ContextMenu';
import { Divider } from '../Divider';
import { ListForEach } from '../List/ListForEach';
import { Menu } from '../Menu';
import { Slider } from '../Slider';
import { Tab } from '../TabView/Tab';
import { onTapGesture } from '../modifiers';
import { requireExpoUIView, withModifiers } from '../utils';

jest.mock('expo', () => jest.requireActual('../../__mocks__/expo'));

describe('requireExpoUIView', () => {
  it('returns the named view from the @expo/ui package', () => {
    const view = requireExpoUIView('FormView');

    expect(view).toBeInstanceOf(Function);
    expect(requireOptionalNative).toHaveBeenCalledWith('@expo/ui');
  });

  it('returns null when @expo/ui is unavailable', () => {
    requireOptionalNative.mockReturnValueOnce(null as any);

    expect(requireExpoUIView('FormView')).toBeNull();
  });

  it('returns null when the view is not defined on @expo/ui', () => {
    requireOptionalNative.mockReturnValueOnce({});

    expect(requireExpoUIView('LegacyV1View')).toBeNull();
  });
});

describe('withModifiers', () => {
  it('returns props unchanged when modifiers are omitted', () => {
    const props = { testID: 'example' };
    expect(withModifiers(props)).toBe(props);
  });

  it('attaches onGlobalEvent when modifiers are provided', () => {
    const onTap = jest.fn();
    const result = withModifiers({
      testID: 'example',
      modifiers: [onTapGesture(onTap)],
    });

    expect(result.testID).toBe('example');
    expect(result.onGlobalEvent).toBeInstanceOf(Function);
    result.onGlobalEvent?.({ nativeEvent: { onTapGesture: {} } });
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});

describe('modifier event listener forwarding', () => {
  it.each([
    [
      'MenuView',
      (onTap: () => void) => (
        <Menu label="Actions" modifiers={[onTapGesture(onTap)]}>
          {null}
        </Menu>
      ),
    ],
    [
      'ContextMenu',
      (onTap: () => void) => <ContextMenu modifiers={[onTapGesture(onTap)]}>{null}</ContextMenu>,
    ],
    ['SliderView', (onTap: () => void) => <Slider value={0.5} modifiers={[onTapGesture(onTap)]} />],
    ['DividerView', (onTap: () => void) => <Divider modifiers={[onTapGesture(onTap)]} />],
    [
      'Tab',
      (onTap: () => void) => (
        <Tab value="home" modifiers={[onTapGesture(onTap)]}>
          {null}
        </Tab>
      ),
    ],
    [
      'ListForEachView',
      (onTap: () => void) => (
        <ListForEach
          data={['a']}
          keyExtractor={(item) => item}
          recycling={false}
          modifiers={[onTapGesture(onTap)]}>
          {() => <Divider />}
        </ListForEach>
      ),
    ],
  ])('forwards modifier events for %s', async (nativeViewName, renderElement) => {
    const onTap = jest.fn();
    await render(renderElement(onTap));

    const nativeProps = findNativeViewProps(nativeViewName);
    expect(nativeProps?.onGlobalEvent).toBeInstanceOf(Function);
    nativeProps.onGlobalEvent({ nativeEvent: { onTapGesture: {} } });
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});
