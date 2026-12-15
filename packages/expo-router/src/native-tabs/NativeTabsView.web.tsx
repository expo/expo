import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';
import { useId, useMemo } from 'react';

import nativeTabsStyles from '../../assets/native-tabs.module.css';
import type { NativeTabOptions, NativeTabsViewProps } from './types';

export function NativeTabsView(props: NativeTabsViewProps) {
  const { tabs, focusedIndex, hidden } = props;
  const currentTab = tabs[focusedIndex]!;
  const defaultTab = useMemo(
    () => currentTab,
    // We don't specify currentTab here, as we don't want to change the default tab when focusedIndex changes
    []
  );
  const value = currentTab.name;
  const onTabChange = (selectedKey: string) => {
    props.onTabChange({ selectedKey, provenance: 0, isNativeAction: true });
  };

  const items = tabs.map((tab) => (
    <TabItem
      key={tab.name}
      name={tab.name}
      title={tab.options.title ?? tab.name}
      accessibilityLabel={tab.options.tabBarItemAccessibilityLabel ?? tab.options.hiddenTitle}
      badgeValue={tab.options.badgeValue}
      onReselect={tab.name === value ? () => onTabChange(tab.name) : undefined}
    />
  ));
  // No triggers when hidden: drop the tabpanel role, its dangling label reference, and the extra tab stop.
  const hiddenPanelProps = hidden
    ? { role: undefined, 'aria-labelledby': undefined, tabIndex: undefined }
    : undefined;
  const children = tabs.map((tab) => {
    return (
      <TabsContent
        key={tab.name}
        value={tab.name}
        className={nativeTabsStyles.tabContent}
        {...hiddenPanelProps}
        forceMount>
        {tab.contentRenderer()}
      </TabsContent>
    );
  });

  return (
    <Tabs
      className={nativeTabsStyles.nativeTabsContainer}
      defaultValue={defaultTab.name}
      value={value}
      onValueChange={onTabChange}
      style={convertNativeTabsPropsToStyleVars(props, currentTab.options)}>
      {!hidden && (
        <TabsList aria-label="Main" className={nativeTabsStyles.navigationMenuRoot}>
          {items}
        </TabsList>
      )}
      {children}
    </Tabs>
  );
}

interface TabItemProps {
  title: string;
  accessibilityLabel?: string;
  badgeValue?: string;
  name: string;
  onReselect?: () => void;
}

function TabItem(props: TabItemProps) {
  const { title, accessibilityLabel, badgeValue, name, onReselect } = props;
  const isBadgeEmpty = badgeValue === ' ';
  const badgeId = useId();
  const hasBadgeText = !!badgeValue && !isBadgeEmpty;

  return (
    <TabsTrigger
      value={name}
      aria-label={accessibilityLabel}
      // `aria-label` replaces the badge text in the accessible name.
      aria-describedby={accessibilityLabel && hasBadgeText ? badgeId : undefined}
      // Match Radix's activation events because a tab switch can update the selection before click.
      onMouseDown={(event) => {
        if (event.button === 0 && !event.ctrlKey) {
          onReselect?.();
        }
      }}
      onKeyDown={(event) => {
        if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) {
          onReselect?.();
        }
      }}
      className={nativeTabsStyles.navigationMenuTrigger}>
      <span className={nativeTabsStyles.tabText}>{title}</span>
      {badgeValue && (
        <div
          id={badgeId}
          className={`${nativeTabsStyles.tabBadge} ${isBadgeEmpty ? nativeTabsStyles.emptyTabBadge : ''}`}>
          {badgeValue}
        </div>
      )}
    </TabsTrigger>
  );
}

function convertNativeTabsPropsToStyleVars(
  props: NativeTabsViewProps | undefined,
  currentTabOptions: NativeTabOptions | undefined
): Record<string, string | undefined> {
  const vars: Record<`--expo-router-tabs-${string}`, string | undefined> = {};
  if (!props) {
    return vars;
  }
  const optionsLabelStyle = currentTabOptions?.labelStyle;
  if (optionsLabelStyle?.fontFamily) {
    vars['--expo-router-tabs-font-family'] = String(optionsLabelStyle.fontFamily);
  }
  if (optionsLabelStyle?.fontSize) {
    vars['--expo-router-tabs-font-size'] = String(optionsLabelStyle.fontSize);
  }
  if (optionsLabelStyle?.fontWeight) {
    vars['--expo-router-tabs-font-weight'] = String(optionsLabelStyle.fontWeight);
  }
  if (optionsLabelStyle?.fontStyle) {
    vars['--expo-router-tabs-font-style'] = String(optionsLabelStyle.fontStyle);
  }
  if (optionsLabelStyle?.color) {
    vars['--expo-router-tabs-text-color'] = String(optionsLabelStyle.color);
  }
  if (currentTabOptions?.selectedLabelStyle?.color) {
    vars['--expo-router-tabs-active-text-color'] = String(
      currentTabOptions?.selectedLabelStyle?.color
    );
  } else if (props.tintColor) {
    vars['--expo-router-tabs-active-text-color'] = String(props.tintColor);
  }
  if (currentTabOptions?.selectedLabelStyle?.fontSize) {
    vars['--expo-router-tabs-active-font-size'] = String(
      currentTabOptions?.selectedLabelStyle?.fontSize
    );
  }
  if (currentTabOptions?.indicatorColor) {
    vars['--expo-router-tabs-active-background-color'] = String(currentTabOptions.indicatorColor);
  }
  if (currentTabOptions?.backgroundColor) {
    vars['--expo-router-tabs-background-color'] = String(currentTabOptions.backgroundColor);
  }
  if (currentTabOptions?.badgeBackgroundColor) {
    vars['--expo-router-tabs-badge-background-color'] = String(
      currentTabOptions.badgeBackgroundColor
    );
  }
  if (currentTabOptions?.badgeTextColor) {
    vars['--expo-router-tabs-badge-text-color'] = String(currentTabOptions.badgeTextColor);
  }
  return vars;
}
