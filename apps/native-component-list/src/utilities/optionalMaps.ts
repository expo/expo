import { Platform, TurboModuleRegistry } from 'react-native';

// react-native-maps calls getEnforcing on import, and BareExpo does not link its native module.
// The module name comes from react-native-maps' src/specs/NativeAirMapsModule.ts.
// react-native-web does not export TurboModuleRegistry.
const maps: typeof import('react-native-maps') | null =
  Platform.OS !== 'web' && !TurboModuleRegistry.get('RNMapsAirModule')
    ? null
    : require('react-native-maps');

export const MapView = maps?.default;
export const Polyline = maps?.Polyline;
