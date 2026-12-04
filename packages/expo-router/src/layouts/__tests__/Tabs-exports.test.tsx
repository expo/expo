import { Tabs as RootTabs } from '../../exports';
import * as VendoredTabs from '../../react-navigation/bottom-tabs';
import { Screen } from '../../views/Screen';
import * as TabsEntry from '../Tabs';

describe('expo-router/js-tabs re-exports', () => {
  it('re-exports every value from ../react-navigation/bottom-tabs', () => {
    const missing = Object.keys(VendoredTabs).filter((key) => !(key in TabsEntry));
    expect(missing).toEqual([]);
  });

  it('exports the Tabs navigator with its static components', () => {
    expect(RootTabs).toBe(TabsEntry.Tabs);
    expect(TabsEntry.default).toBe(TabsEntry.Tabs);
    expect(TabsEntry.Tabs.Screen).toBe(Screen);
    expect(TabsEntry.Tabs.Protected).toBeDefined();
  });

  it('exports the JS tabs props helper', () => {
    expect(TabsEntry.createJSTabsProps).toBeDefined();
  });

  it('resolves transition easing lazily', () => {
    expect(TabsEntry.TransitionSpecs.FadeSpec.config).toMatchObject({
      duration: 150,
      easing: expect.any(Function),
    });
    expect(TabsEntry.TransitionSpecs.ShiftSpec.config).toMatchObject({
      duration: 150,
      easing: expect.any(Function),
    });
  });
});
