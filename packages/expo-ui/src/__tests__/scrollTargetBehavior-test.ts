Object.defineProperty(globalThis, '__DEV__', {
  value: false,
  configurable: true,
});

jest.mock('expo', () => ({
  requireNativeModule: jest.fn(() => ({})),
}));

const { scrollTargetBehavior } = require('../swift-ui/modifiers');

it('passes the view-aligned scroll limit to SwiftUI', () => {
  expect(scrollTargetBehavior('viewAligned', { limitBehavior: 'alwaysByOne' })).toEqual({
    $type: 'scrollTargetBehavior',
    behavior: 'viewAligned',
    limitBehavior: 'alwaysByOne',
  });
});
