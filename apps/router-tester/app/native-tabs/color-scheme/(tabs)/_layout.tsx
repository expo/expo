import { NativeTabs } from 'expo-router/native-tabs';

export default function Layout() {
  return (
    <NativeTabs activityEnabled>
      <NativeTabs.Trigger name="index" testID="e2e-tab-first">
        <NativeTabs.Trigger.Label>First</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="1.circle" md="looks_one" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="second" testID="e2e-tab-second">
        <NativeTabs.Trigger.Label>Second</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="2.circle" md="looks_two" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
