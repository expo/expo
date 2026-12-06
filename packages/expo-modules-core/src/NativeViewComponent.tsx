'use client';

import { type ComponentType, type Ref, useCallback } from 'react';
import { type HostComponent, NativeComponentRegistry } from 'react-native';

import { hasAriaProps, mapAriaProps } from './ariaProps';
import { addAttributeDiffing } from './nativeViewProps';
import { requireOptionalNativeModule } from './requireNativeModule';

/**
 * The components that `createNativeViewComponent` created, by their component name. Native calls it again
 * when `import * as` copies the lazy getter of a view to another object, and the registry of host components
 * throws when a name is registered twice.
 */
const nativeViewComponentsCache = new Map<string, ComponentType<any>>();

/**
 * The non-enumerable property of a module object that holds the component of the module's default view.
 * Native defines it together with a property for each view of Expo Modules v2.
 */
const DEFAULT_VIEW_PROPERTY = '__expo_default_view__';

/**
 * Marks the components that `createNativeViewComponent` creates, so that a module function or constant
 * with the name of a view is never taken for its component.
 */
const NATIVE_VIEW_COMPONENT = Symbol.for('expo.nativeViewComponent');

/**
 * Creates the React component of a view of Expo Modules v2. Native calls it through
 * `expo.__createNativeViewComponent` the first time JS reads the view from its module or package.
 *
 * @param name The component name that native registered, e.g. `ViewManagerAdapter_Cards_CardView`.
 * @param displayName The name that React DevTools and errors show, e.g. `CardView`.
 * @param validAttributes The names of the view's props.
 * @param directEventTypes The view's events, keyed by the normalized event name.
 * @param members The view's `@JS` members, functions and properties, or `undefined` when the view has none.
 */
export function createNativeViewComponent(
  name: string,
  displayName: string,
  validAttributes: Record<string, true>,
  directEventTypes: Record<string, { registrationName: string }>,
  members?: object
): ComponentType<any> {
  const cachedComponent = nativeViewComponentsCache.get(name);
  if (cachedComponent) {
    return cachedComponent;
  }
  const HostView = NativeComponentRegistry.get(name, () => ({
    uiViewClassName: name,
    // Shared objects go to native as JS objects. The props decoder of the view reads their native state.
    validAttributes: addAttributeDiffing(validAttributes),
    directEventTypes,
  }));

  const NativeView: ComponentType<any> = members
    ? createNativeViewWithMembers(HostView, members)
    : // `ref` is a regular prop in React 19, so spreading the props passes it to the host view.
      function NativeView(props: Record<string, any>) {
        return <HostView {...(hasAriaProps(props) ? mapAriaProps(props) : props)} />;
      };
  NativeView.displayName = displayName;
  Object.defineProperty(NativeView, NATIVE_VIEW_COMPONENT, { value: true });
  nativeViewComponentsCache.set(name, NativeView);
  return NativeView;
}

/**
 * Creates the component of a view with `@JS` members. Its ref gets the host instance with the members in its
 * prototype chain, so `ref.current.play()` calls the function on the native view of that instance, and
 * `measure`, `focus` and `setNativeProps` keep working. A native member finds the view by the
 * `__nativeTag` of the instance that it's called on.
 */
function createNativeViewWithMembers(
  HostView: HostComponent<any>,
  members: object
): ComponentType<any> {
  // The prototype of the host instances, with the members. It's created from the first host instance, so its
  // own prototype is the prototype of the host instances, which this file doesn't import.
  let membersPrototype: object | null = null;

  return function NativeView(props: Record<string, any>) {
    const userRef: Ref<object> | undefined = props.ref;
    const setRef = useCallback(
      (instance: object | null) => {
        if (!instance) {
          return;
        }
        membersPrototype ??= Object.create(
          Object.getPrototypeOf(instance),
          Object.getOwnPropertyDescriptors(members)
        );
        if (Object.getPrototypeOf(instance) !== membersPrototype) {
          Object.setPrototypeOf(instance, membersPrototype);
        }
        return attachRef(userRef, instance);
      },
      [userRef]
    );
    return <HostView {...(hasAriaProps(props) ? mapAriaProps(props) : props)} ref={setRef} />;
  };
}

/**
 * Sets the instance on a ref of either kind, and returns the cleanup that React 19 calls when the ref is detached.
 */
function attachRef<T>(ref: Ref<T> | undefined, instance: T): (() => void) | undefined {
  if (typeof ref === 'function') {
    const cleanup = ref(instance);
    return typeof cleanup === 'function' ? cleanup : () => ref(null);
  }
  if (ref) {
    ref.current = instance;
    return () => {
      ref.current = null;
    };
  }
  return undefined;
}

/**
 * Returns the component that native created with `createNativeViewComponent` for a view of
 * Expo Modules v2, or `null` for other views.
 */
export function getNativeViewComponent<P>(
  moduleName: string,
  viewName?: string
): ComponentType<P> | null {
  const nativeModule = requireOptionalNativeModule(moduleName);
  if (!nativeModule) {
    return null;
  }
  const component = nativeModule[viewName ?? DEFAULT_VIEW_PROPERTY];
  return typeof component === 'function' && component[NATIVE_VIEW_COMPONENT] === true
    ? component
    : null;
}
