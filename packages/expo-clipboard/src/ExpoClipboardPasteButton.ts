import { requireOptionalNative } from 'expo';
import { Platform } from 'react-native';

let ExpoClipboard: any;

if (Platform.OS === 'ios') {
  ExpoClipboard = requireOptionalNative('expo-clipboard')?.ClipboardPasteButton;
}

export default ExpoClipboard;
