import { Link } from 'expo-router';
import { useState } from 'react';
import {
  Button,
  Pressable,
  Text,
  View,
  type HostInstance,
  type LayoutRectangle,
} from 'react-native';

// The element inspector is not in release builds. Use the Fabric hit test that the inspector calls.
const {
  fabricUIManager,
  getNodeFromPublicInstance,
} = require('react-native/react-private-interface');

export default function InspectorScreen() {
  const [container, setContainer] = useState<HostInstance | null>(null);
  const [containerFrame, setContainerFrame] = useState<LayoutRectangle | null>(null);
  const [target, setTarget] = useState<HostInstance | null>(null);
  const [hit, setHit] = useState('None');

  const hitTestTarget = () => {
    if (!container || !containerFrame || !target) {
      return;
    }
    target.measureLayout(container, (x, y, width, height) => {
      // The hit test reads the point in the coordinates of the container's parent.
      fabricUIManager.findNodeAtPoint(
        getNodeFromPublicInstance(container),
        containerFrame.x + x + width / 2,
        containerFrame.y + y + height / 2,
        // The handle is a React fiber. Its `type` is the host component name.
        (handle: any) => {
          const instance = handle?.stateNode?.canonical?.publicInstance;
          setHit(instance === target ? 'Inspector target' : String(handle?.type));
        }
      );
    });
  };

  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 100, gap: 16 }}>
      <Button
        testID="e2e-link-preview-inspector-hit-test"
        title="Hit test"
        onPress={hitTestTarget}
      />
      <Text testID="e2e-link-preview-inspector-hit">Hit: {hit}</Text>
      {/* Link wrappers after the target in the same parent must not catch a hit on the target. */}
      <View
        ref={setContainer}
        onLayout={(event) => setContainerFrame(event.nativeEvent.layout)}
        style={{ gap: 16 }}>
        <Text ref={setTarget} style={{ fontSize: 24 }}>
          Inspector target
        </Text>
        <Link href="/link-preview/details">
          <Link.Trigger>Link with preview</Link.Trigger>
          <Link.Preview />
        </Link>
        <Link href="/link-preview/details" asChild>
          <Link.Trigger withAppleZoom>
            <Pressable>
              <Text>Link with zoom</Text>
            </Pressable>
          </Link.Trigger>
        </Link>
      </View>
    </View>
  );
}
