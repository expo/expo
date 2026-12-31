import { useTheme } from 'ThemeProvider';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

// A ScrollView keeps every image mounted. Android then holds all of them in its texture cache.
const IMAGES_COUNT = 40;
const WINDOW_SIZE = Dimensions.get('window');
const IMAGE_SIZE = Math.ceil(WINDOW_SIZE.width);
const IMAGE_PIXEL_SIZE = Math.ceil(IMAGE_SIZE * WINDOW_SIZE.scale);
const DATA: number[] = Array(IMAGES_COUNT).fill(0);

export default function ImageHardwareBitmapsScreen() {
  const { theme } = useTheme();
  const [allowHardwareBitmaps, setAllowHardwareBitmaps] = useState(false);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: theme.text.default }]}>allowHardwareBitmaps</Text>
        <Switch value={allowHardwareBitmaps} onValueChange={setAllowHardwareBitmaps} />
      </View>
      <ScrollView>
        {DATA.map((_, index) => (
          <Image
            key={index}
            style={styles.image}
            source={{ uri: `https://picsum.photos/id/${10 + index}/${IMAGE_PIXEL_SIZE}` }}
            allowHardwareBitmaps={allowHardwareBitmaps}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
  },
  label: {
    fontSize: 16,
  },
  image: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    marginBottom: 8,
  },
});
