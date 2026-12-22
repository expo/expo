import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { ExperimentalBlurMethod } from 'expo-blur';
import React from 'react';
import { StyleSheet, ScrollView, Platform } from 'react-native';

import { BodyText } from '../../components/BodyText';
import BlurViewWithControls from './BlurViewWithControls';

const blurStyles = [
  'light',
  'dark',
  'default',
  'extraLight',
  'regular',
  'prominent',
  'systemUltraThinMaterial',
  'systemThinMaterial',
  'systemMaterial',
  'systemThickMaterial',
  'systemChromeMaterial',
  'systemUltraThinMaterialLight',
  'systemThinMaterialLight',
  'systemMaterialLight',
  'systemThickMaterialLight',
  'systemChromeMaterialLight',
  'systemUltraThinMaterialDark',
  'systemThinMaterialDark',
  'systemMaterialDark',
  'systemThickMaterialDark',
  'systemChromeMaterialDark',
] as const;

const blurMethods: ExperimentalBlurMethod[] = ['none', 'dimezisBlurView'];

export default function BlurViewScreen() {
  const [blurMethod, setBlurMethod] = React.useState<ExperimentalBlurMethod>('none');
  return (
    <ScrollView style={styles.container}>
      {Platform.OS === 'android' && (
        <>
          <BodyText style={styles.text}>Blur method:</BodyText>
          <SegmentedControl
            values={blurMethods}
            selectedIndex={blurMethods.indexOf(blurMethod)}
            onChange={(event) => {
              setBlurMethod(event.nativeEvent.value as ExperimentalBlurMethod);
            }}
          />
        </>
      )}
      {blurStyles.map((tint) => (
        <BlurViewWithControls key={tint} tint={tint} blurMethod={blurMethod} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  text: {
    marginLeft: 10,
  },
});
