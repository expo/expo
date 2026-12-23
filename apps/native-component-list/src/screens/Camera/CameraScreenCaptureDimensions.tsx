import { CameraView, type CameraCapturedPicture } from 'expo-camera';
import { Image as ExpoImage } from 'expo-image';
import React, { useRef, useState } from 'react';
import { View, StyleSheet, Button, Text, Image, Platform, ScrollView } from 'react-native';

type Check = { label: string; ok: boolean | null; detail: string };

function getDecodedSize(uri: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

export default function CameraScreenCaptureDimensions() {
  const ref = useRef<CameraView>(null);
  const [photo, setPhoto] = useState<CameraCapturedPicture | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [error, setError] = useState<string | undefined>();

  const takePicture = async () => {
    if (!ref.current) {
      return;
    }
    setError(undefined);
    try {
      const result = await ref.current.takePictureAsync({ exif: true, quality: 1 });
      if (!result?.uri) {
        setError('No image returned');
        return;
      }
      setPhoto(result);

      const decoded = await getDecodedSize(result.uri);
      const exif = result.exif ?? {};
      const orientation = exif.Orientation;
      const quarterTurn = typeof orientation === 'number' && orientation >= 5 && orientation <= 8;

      // The returned size is the display size. The EXIF dimensions describe the unrotated pixels.
      const encodedWidth = quarterTurn ? result.height : result.width;
      const encodedHeight = quarterTurn ? result.width : result.height;

      // Some Android cameras omit both pixel dimensions or report 0×0.
      const useImageTags =
        Platform.OS === 'android' &&
        (exif.PixelXDimension ?? 0) === 0 &&
        (exif.PixelYDimension ?? 0) === 0;
      const pixelX = useImageTags ? exif.ImageWidth : exif.PixelXDimension;
      const pixelY = useImageTags ? exif.ImageLength : exif.PixelYDimension;
      const dimensionTags = useImageTags ? 'ImageWidth/Length' : 'PixelX/YDimension';
      const unavailable = useImageTags && (pixelX ?? 0) === 0 && (pixelY ?? 0) === 0;

      setChecks([
        {
          label: 'Returned size matches the decoded image',
          ok: decoded.width === result.width && decoded.height === result.height,
          detail: `returned ${result.width}×${result.height}, file ${decoded.width}×${decoded.height}`,
        },
        {
          label: 'EXIF dimensions match the encoded size',
          ok: unavailable ? null : pixelX === encodedWidth && pixelY === encodedHeight,
          detail: unavailable
            ? 'Skipped because the camera supplied no EXIF dimensions'
            : `${dimensionTags} ${pixelX}×${pixelY}, expected ${encodedWidth}×${encodedHeight}`,
        },
        {
          label: 'EXIF orientation tag is present and valid',
          ok: typeof orientation === 'number' && orientation >= 1 && orientation <= 8,
          detail: `orientation ${orientation}`,
        },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.row}>
        <CameraView style={styles.camera} ref={ref} />
        {photo && <ExpoImage source={{ uri: photo.uri }} style={styles.picture} />}
      </View>
      <Button onPress={takePicture} title="Take Picture" />
      {error && <Text style={styles.error}>{error}</Text>}
      {checks.length > 0 && (
        <View style={styles.infoBox}>
          {checks.map((check) => (
            <View key={check.label} style={styles.checkRow}>
              <Text style={styles.checkMark}>
                {check.ok === null ? '➖' : check.ok ? '✅' : '❌'}
              </Text>
              <View style={styles.checkText}>
                <Text style={styles.checkLabel}>{check.label}</Text>
                <Text style={styles.checkDetail}>{check.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    padding: 10,
  },
  row: {
    height: 300,
    flexDirection: 'row',
  },
  camera: {
    flex: 1,
    margin: 10,
    borderRadius: 10,
    borderColor: 'black',
    borderWidth: 2,
  },
  picture: {
    flex: 1,
    margin: 10,
    borderColor: 'black',
    borderWidth: 2,
    borderRadius: 10,
  },
  error: {
    margin: 10,
    color: 'red',
  },
  infoBox: {
    padding: 10,
    margin: 10,
    backgroundColor: '#f0f2f0',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'black',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  checkMark: {
    fontSize: 20,
    marginRight: 8,
  },
  checkText: {
    flex: 1,
  },
  checkLabel: {
    fontWeight: 'bold',
  },
  checkDetail: {
    color: '#555',
  },
});
