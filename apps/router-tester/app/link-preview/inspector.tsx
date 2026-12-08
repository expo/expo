import { Link } from 'expo-router';
import { useEffect } from 'react';
import { DeviceEventEmitter, Pressable, Text, View } from 'react-native';

export default function InspectorScreen() {
  // Maestro cannot open the dev menu. Send the event of its "Toggle Element Inspector" item.
  useEffect(() => {
    DeviceEventEmitter.emit('toggleElementInspector');
    return () => DeviceEventEmitter.emit('toggleElementInspector');
  }, []);

  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 100, gap: 16 }}>
      <InspectorTarget />
      <Link href="/link-preview/one">
        <Link.Trigger>Link with preview</Link.Trigger>
        <Link.Preview />
      </Link>
      <Link href="/link-preview/zoom-dest" asChild>
        <Link.Trigger withAppleZoom>
          <Pressable>
            <Text>Link with zoom</Text>
          </Pressable>
        </Link.Trigger>
      </Link>
    </View>
  );
}

function InspectorTarget() {
  return <Text style={{ fontSize: 24 }}>Inspector target</Text>;
}
