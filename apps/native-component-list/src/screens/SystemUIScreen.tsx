import * as SystemUI from 'expo-system-ui';
import * as React from 'react';
import { ColorValue, ScrollView, StyleSheet, View } from 'react-native';

import Button from '../components/Button';
import { Page, Section } from '../components/Page';
import { getRandomColor } from '../utilities/getRandomColor';

export default function SystemUIScreen() {
  return (
    <ScrollView>
      <Page>
        <Section title="Background Color">
          <BackgroundColorExample />
        </Section>
      </Page>
    </ScrollView>
  );
}

SystemUIScreen.navigationOptions = {
  title: 'System UI',
};

function BackgroundColorExample() {
  const [color, setColor] = React.useState<ColorValue | null>(null);

  const refreshColor = React.useCallback(async () => {
    setColor(await SystemUI.getBackgroundColorAsync());
  }, []);

  React.useEffect(() => {
    refreshColor();
  }, [refreshColor]);

  return (
    <>
      <View style={[styles.swatch, { backgroundColor: color ?? undefined }]} />
      <Button
        onPress={async () => {
          await SystemUI.setBackgroundColorAsync(getRandomColor());
          await refreshColor();
        }}
        title="Set background color to random color"
      />
      <Button onPress={refreshColor} title={`Get background color: ${color?.toString()}`} />
    </>
  );
}

const styles = StyleSheet.create({
  swatch: {
    height: 80,
    marginBottom: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.3)',
  },
});
