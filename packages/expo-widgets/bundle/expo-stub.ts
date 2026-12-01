import ExpoUI from './modules/expo-ui';

const nativeModuleStubs: Record<string, any> = { ExpoUI };

function createPackageStub(): Record<string, any> {
  const cache: Record<string, React.ComponentType<any>> = {};
  return new Proxy(cache, {
    get(target, property, receiver) {
      if (
        typeof property !== 'string' ||
        property === 'then' ||
        property === '__esModule' ||
        property === 'toJSON'
      ) {
        return undefined;
      }
      if (property in target) {
        return Reflect.get(target, property, receiver);
      }
      const stub = createViewStub(property);
      target[property] = stub;
      return stub;
    },
  });
}

// The objects of `expo.packages`. Each property resolves to a cached view stub on first read so
// `@expo/ui` views migrated to Expo Modules v2 work without maintaining a manual list here.
const nativePackageStubs: Record<string, Record<string, any>> = {
  '@expo/ui': createPackageStub(),
};

export function requireNativeModule(name: string) {
  return nativeModuleStubs[name] ?? {};
}

export function requireOptionalNative(packageName: string) {
  return nativePackageStubs[packageName] ?? null;
}

export function requireNativeView(moduleName: string, viewName: string) {
  return createViewStub(viewName);
}

function createViewStub(viewName: string) {
  const wrapper = {
    [viewName]: (props?: Record<string, any>) => {
      return {
        type: viewName,
        props: props || {},
      };
    },
  };
  return wrapper[viewName] as unknown as React.ComponentType<any>;
}
