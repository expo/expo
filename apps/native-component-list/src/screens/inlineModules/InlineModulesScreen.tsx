import { requireNativeModule, requireNativeView, requireOptionalNative } from 'expo';
import { useState } from 'react';
import { StyleSheet, View, Platform } from 'react-native';

import { BodyText } from '../../components/BodyText';
import HeadingText from '../../components/HeadingText';
import MonoText from '../../components/MonoText';
import { ScrollPage } from '../../components/Page';

type SimpleModuleV2Type = {
  test: string;
  add(a: number, b: number): number;
};

const SimpleModule = requireNativeModule('SimpleModule');
const SimpleModuleV2 = requireNativeModule<SimpleModuleV2Type>('SimpleModuleV2');
const TestView = requireNativeView('TestView');

const localPackage = Platform.OS === 'ios' ? requireOptionalNative('$local') : null;

function incrementSimpleCounter(): string {
  const SimpleCounter = localPackage?.SimpleCounter;
  return SimpleCounter ? String(new SimpleCounter(1).increment()) : 'not in the package';
}

const v2Constant = Platform.OS === 'android' ? 'Kotlin constant 4721' : 'Swift constant 4721';
const v2Declaration = `@JS
${Platform.OS === 'android' ? 'val' : 'let'} test = "${v2Constant}"`;

export default function InlineModulesScreen() {
  const [inlineModuleConstant] = useState(
    Platform.OS === 'android' ? 'Kotlin constant 7610' : 'Swift constant 1283'
  );

  return (
    <ScrollPage>
      <View>
        <HeadingText>Inline module</HeadingText>
        <BodyText>
          In the inline module there is a 'test' constant set to "{inlineModuleConstant}".
        </BodyText>
        <MonoText>
          {`Constant("test") {
  return "${inlineModuleConstant}"
}`}
        </MonoText>
        <BodyText>Below you should see this constant accessed from the module </BodyText>
        <MonoText>{SimpleModule.test}</MonoText>
      </View>
      <View>
        <HeadingText>Inline module (Expo Modules API 2.0)</HeadingText>
        <BodyText>
          This inline module uses the `@ExpoModule` macro. Its 'test' property is set to "
          {v2Constant}".
        </BodyText>
        <MonoText>{v2Declaration}</MonoText>
        <BodyText>Below you should see this property and the result of `add(2, 3)`</BodyText>
        <MonoText>{`${SimpleModuleV2.test}\nadd(2, 3) = ${SimpleModuleV2.add(2, 3)}`}</MonoText>
        {Platform.OS === 'ios' ? (
          <>
            <BodyText>Like local modules, it is in the `$local` package</BodyText>
            <MonoText>
              {`typeof requireNative('$local').SimpleModuleV2 = ${typeof localPackage?.SimpleModuleV2}`}
            </MonoText>
            <BodyText>The package also has `SimpleCounter`, an inline shared object</BodyText>
            <MonoText>{`new SimpleCounter(1).increment() = ${incrementSimpleCounter()}`}</MonoText>
          </>
        ) : null}
      </View>
      <HeadingText> Inline view </HeadingText>
      <BodyText>
        Below you should see an inline view - expo web view showing Expo Modules API docs.
      </BodyText>
      <TestView style={styles.viewContainer} url="https://docs.expo.dev/modules/" />
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  viewContainer: {
    height: 400,
    overflow: 'hidden',
  },
});
