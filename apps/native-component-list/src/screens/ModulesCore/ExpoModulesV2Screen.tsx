import { requireOptionalNativeModule } from 'expo';
import { DemoView, getExpoV2Demo } from 'expo-v2-demo';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import Button from '../../components/Button';
import HeadingText from '../../components/HeadingText';
import MonoText from '../../components/MonoText';

function describeExpoV2Demo(): string {
  const demo = getExpoV2Demo();
  if (!demo) {
    return 'expo.modules.ExpoV2Demo is not installed';
  }

  try {
    const point = demo.translate({ x: 1, y: 2 }, 10, 20);

    return [
      `add(2, 3) = ${demo.add(2, 3)}`,
      `greet('native-component-list') = ${demo.greet('native-component-list')}`,
      `translate({ x: 1, y: 2 }, 10, 20) = { x: ${point.x}, y: ${point.y} }`,
    ].join('\n');
  } catch (error: any) {
    return `failed: ${error?.message ?? String(error)}`;
  }
}

function DemoViewExample() {
  const [count, setCount] = useState(0);

  if (!getExpoV2Demo()) {
    return <MonoText>expo.modules.ExpoV2Demo is not installed</MonoText>;
  }
  return (
    <>
      <DemoView
        style={styles.demoView}
        title={`Pressed ${count} times`}
        color={count % 2 === 0 ? 'lightblue' : 'orange'}
      />
      <Button title="Press" onPress={() => setCount((value) => value + 1)} />
    </>
  );
}

export default function ExpoModulesV2Screen() {
  return (
    <ScrollView style={styles.scrollView}>
      <HeadingText>ExpoV2Demo</HeadingText>
      <MonoText>{describeExpoV2Demo()}</MonoText>

      <HeadingText>Shared namespace</HeadingText>
      <MonoText>
        {[
          `Object.keys(expo.modules) has ExpoV2Demo = ${Object.keys((globalThis as any).expo?.modules ?? {}).includes('ExpoV2Demo')}`,
          `requireOptionalNativeModule('ExpoAsset') = ${typeof requireOptionalNativeModule('ExpoAsset')}`,
        ].join('\n')}
      </MonoText>

      <HeadingText>DemoView</HeadingText>
      <DemoViewExample />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    padding: 10,
  },
  demoView: {
    height: 80,
    marginBottom: 10,
  },
});
