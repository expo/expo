# Stack header and toolbar

Choose the test that fails for the bug. Add both layers only when each catches a distinct failure.

- For prop conversion or forwarding, extend the component test, such as [StackToolbarButton](./__tests__/StackToolbarButton.test.ios.tsx). Check the affected documented behavior, including defaults, prop combinations, and warnings where relevant. Treat omitted boolean props separately from explicit `false` when their behavior differs.
- For placement or interaction with the header, use `renderRouter` in the [iOS](./__tests__/StackToolbar.integration.test.ios.tsx) or [Android](./__tests__/StackToolbar.integration.test.android.tsx) integration suite. Keep the real navigation tree and mock the native boundary. Check render counts when the regression concerns rerenders.

## iOS placement

For bottom placement, check the rendered `RouterToolbarItem` elements and their props.

For left and right placement, [useHeaderConfigProps](../../react-navigation/native-stack/views/useHeaderConfigProps.tsx) transforms Router options before they reach `react-native-screens`. Assert the resulting `ScreenStackItem` props. For example, render a left button with `icon="sidebar.left"` and a right button with `icon="gear"` and check each side directly.

```tsx
const headerConfig = MockedScreenStackItem.mock.lastCall?.[0].headerConfig;
expect(headerConfig?.headerLeftBarButtonItems?.[0]).toMatchObject({
  type: 'button',
  icon: { type: 'sfSymbol', name: 'sidebar.left' },
});
expect(headerConfig?.headerRightBarButtonItems?.[0]).toMatchObject({
  type: 'button',
  icon: { type: 'sfSymbol', name: 'gear' },
});
```
