import uuid from '../uuid/index.web';
import { EventEmitter, NativeModule, SharedObject, SharedRef } from './CoreModule';

// jest-expo imports to this file directly without going through the global types
// Exporting the types to let jest-expo to know the globalThis types
export * from '../ts-declarations/global';

export function installExpoGlobalPolyfill() {
  if (globalThis.expo) return;

  globalThis.expo = {
    EventEmitter,
    NativeModule,
    SharedObject,
    SharedRef,
    modules: globalThis.ExpoDomWebView?.expoModulesProxy ?? {},
    packages: {},
    uuidv4: uuid.v4,
    uuidv5: uuid.v5,
    getViewConfig: () => {
      throw new Error('Method not implemented.');
    },
    reloadAppAsync: async () => {
      window.location.reload();
    },
    getDevReloadState: () => null,
    setDevReloadState: () => {},

    expoModulesCoreVersion: undefined,
    cacheDir: undefined,
    documentsDir: undefined,
    isRunningOnQuest: false,

    installOnUIRuntime: (_uiRuntimeHolder: object) => {
      throw new Error('Method not implemented.');
    },
  };
}
