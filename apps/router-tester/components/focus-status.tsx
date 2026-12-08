import { useIsFocused, usePathname } from 'expo-router';
import { Text } from 'react-native';

export function FocusStatus({ testID }: { testID: string }) {
  const pathname = usePathname();
  const isFocused = useIsFocused();

  return (
    <Text testID={testID}>
      Pathname: {pathname}, focused: {String(isFocused)}
    </Text>
  );
}
