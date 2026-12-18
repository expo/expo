import { requireNative } from 'expo';
import { Platform } from 'react-native';

let ExpoClipboard: any;

if (Platform.OS === 'ios') {
  ExpoClipboard = requireNative('expo-clipboard').ClipboardPasteButton;
}

export default ExpoClipboard;
