import { BlurTargetView, BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';

const backgroundImage = require('../../../assets/images/example1.jpg');

export default function BlurViewZeroIntensityScreen() {
  const blurTargetRef = useRef<View | null>(null);
  const [intensity, setIntensity] = useState(0);

  return (
    <View style={styles.container}>
      <View>
        <BlurTargetView ref={blurTargetRef} style={styles.blurTarget}>
          <Image style={styles.image} contentFit="cover" source={backgroundImage} />
        </BlurTargetView>
        <BlurView
          blurTarget={blurTargetRef}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={intensity}
          style={styles.blurView}>
          <Text style={styles.text}>intensity: {intensity}</Text>
        </BlurView>
      </View>
      <View style={styles.buttons}>
        <Button title="0" onPress={() => setIntensity(0)} />
        <Button title="50" onPress={() => setIntensity(50)} />
        <Button title="100" onPress={() => setIntensity(100)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blurTarget: {
    width: 300,
    height: 300,
  },
  image: {
    ...StyleSheet.absoluteFill,
  },
  blurView: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgb(120,20,20)',
    color: 'white',
    fontWeight: 'bold',
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
});
