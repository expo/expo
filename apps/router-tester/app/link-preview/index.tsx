import { Link, Stack, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Index() {
  const pathname = usePathname();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Link Preview' }} />
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
      <Text testID="e2e-link-preview-pathname">Pathname: {pathname}</Text>
      <Link href="/link-preview/preview" asChild>
        <Button testID="e2e-open-preview" title="Preview" />
      </Link>
      <Link href="/link-preview/menu" asChild>
        <Button testID="e2e-open-menu" title="Menu" />
      </Link>
      <Link href="/link-preview/zoom-dimming" asChild>
        <Button testID="e2e-open-zoom-dimming" title="Zoom dimming" />
      </Link>
    </ScrollView>
  );
}
