import { type SFSymbol } from 'sf-symbols-typescript';

import { type CommonViewModifierProps } from '../types';
import { requireExpoUIView, withModifiers } from '../utils';

export interface TabProps extends CommonViewModifierProps {
  /**
   * Identifies this tab. Matched against the parent `TabView`'s `selection`
   * and `defaultSelection` props.
   */
  value: string;
  /**
   * Text label shown in the tab bar or sidebar.
   */
  label?: string;
  /**
   * SF Symbol name shown alongside the label.
   */
  systemImage?: SFSymbol;
  /**
   * The name of an image in the app's asset catalog to use as the tab icon.
   * Takes precedence over `systemImage` when both are set.
   * SwiftUI uses the rendering mode specified in the asset catalog.
   * Testing custom icons requires a development build because Expo Go doesn't include
   * the app's image sets.
   */
  assetName?: string;
  /**
   * The tab's content — rendered when this tab is selected.
   */
  children: React.ReactNode;
}

const TabNativeView = requireExpoUIView<TabProps>('Tab');

/**
 * Defines a single tab inside a `TabView`.
 *
 * @example
 * ```tsx
 * <TabView selection={selected} onSelectionChange={setSelected}>
 *   <TabView.Tab value="home" label="Home" systemImage="house"><Home /></TabView.Tab>
 *   <TabView.Tab value="profile" label="Profile" systemImage="person"><Profile /></TabView.Tab>
 * </TabView>
 * ```
 *
 * @platform ios
 */
export function Tab(props: TabProps) {
  return <TabNativeView {...withModifiers(props)} />;
}
