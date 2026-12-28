import 'expo/types';
import '@expo/internal-scripts/types/react-server-dom-webpack.d.ts';

declare module 'expo-router/_async-server-import' {
  export function asyncServerImport(moduleId: string): Promise<any>;
}
