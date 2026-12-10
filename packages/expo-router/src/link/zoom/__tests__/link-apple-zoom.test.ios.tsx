import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { LinkZoomTransitionSource } from '../../preview/native';
import { isZoomTransitionEnabled } from '../ZoomTransitionEnabler';
import { LinkAppleZoom } from '../link-apple-zoom';
import { ZoomTransitionSourceContext } from '../zoom-transition-context';

jest.mock('../../preview/native', () => ({
  LinkZoomTransitionSource: jest.fn(({ children }) => {
    const { View } = require('react-native');
    return <View testID="zoom-transition-source">{children}</View>;
  }),
}));

jest.mock('../ZoomTransitionEnabler', () => ({
  isZoomTransitionEnabled: jest.fn(() => true),
}));

const MockedSource = LinkZoomTransitionSource as jest.Mock;
const MockedIsEnabled = isZoomTransitionEnabled as jest.Mock;

function makeContextValue(identifier = 'source-123') {
  return {
    identifier,
    hasZoomSource: false,
    addSource: jest.fn(),
    removeSource: jest.fn(),
  };
}

describe('LinkAppleZoom', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MockedIsEnabled.mockReturnValue(true);
  });

  it('forwards dimmingVisualEffect and dimmingColor to LinkZoomTransitionSource', async () => {
    await render(
      <ZoomTransitionSourceContext value={makeContextValue()}>
        <LinkAppleZoom dimmingVisualEffect="systemThinMaterial" dimmingColor="rgba(0, 0, 0, 0.25)">
          <Text testID="child">Zoom child</Text>
        </LinkAppleZoom>
      </ZoomTransitionSourceContext>
    );

    expect(screen.getByTestId('zoom-transition-source')).toBeTruthy();
    const sourceProps = MockedSource.mock.calls[0][0];
    expect(sourceProps.identifier).toBe('source-123');
    expect(sourceProps.dimmingVisualEffect).toBe('systemThinMaterial');
    expect(sourceProps.dimmingColor).toBe('rgba(0, 0, 0, 0.25)');
  });

  it('omits dimming props when zoom transition is disabled', async () => {
    MockedIsEnabled.mockReturnValue(false);

    await render(
      <LinkAppleZoom dimmingVisualEffect="systemThinMaterial" dimmingColor="#000000">
        <Text testID="fallback-child">Fallback</Text>
      </LinkAppleZoom>
    );

    expect(MockedSource).not.toHaveBeenCalled();
    const child = screen.getByTestId('fallback-child');
    expect(child.props.dimmingVisualEffect).toBeUndefined();
    expect(child.props.dimmingColor).toBeUndefined();
  });
});
