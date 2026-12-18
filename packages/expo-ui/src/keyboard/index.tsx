import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type Ref,
  type RefObject,
} from 'react';
import type { HostInstance } from 'react-native';
import type { TextInputFocusTracking } from 'react-native/unstable-internals-do-not-use';

import { useMergeRefs } from '../utils/useMergeRefs';
import { useTextInputFocusTracking } from './useTextInputFocusTracking';

/**
 * React Native decides whether a touch dismissed the keyboard by comparing the
 * focused instance in `TextInputState` against the `event.target` of the touch.
 * A hosted field can never be that target — SwiftUI children are virtual and
 * Compose children carry no React tag — so every touch inside a host resolves to
 * the host, and the host is what React Native has to be told about.
 *
 * Fields drive all of it. The host lends its native view as the address, and
 * passes React Native's focus and blur requests on to its fields.
 */

/** A hosted field, identified by object identity and able to act on itself. */
type HostedField = {
  focus: () => void;
  blur: () => void;
};

/** One host's fields: which are mounted, which report focus. */
type HostEntry = {
  tracking: TextInputFocusTracking;
  mounted: Set<HostedField>;
  focused: Set<HostedField>;
  lastFocused: HostedField | null;
};

/** The wrapper component that `requireNativeView` returns. */
type NativeViewWrapper = {
  getNativeRef?: () => HostInstance | null;
};

/** The subset of a field's imperative handle a host needs. */
type TextInputHandle = {
  focus: () => unknown;
  blur: () => unknown;
};

// Weak so a host whose fields never unregister cannot outlive its view tree.
// Entries are still removed explicitly, since unregistering from React Native
// matters for correctness, not only for memory.
const hosts = new WeakMap<HostInstance, HostEntry>();

const hostFocusHandlers = {
  onFocus: (instance: HostInstance) => hosts.get(instance)?.lastFocused?.focus(),
  onBlur: (instance: HostInstance) =>
    hosts.get(instance)?.focused.forEach((focusedField) => focusedField.blur()),
};

type TextInputHost = {
  hostRef: RefObject<NativeViewWrapper | null>;
  tracking: TextInputFocusTracking;
};

const TextInputHostContext = createContext<TextInputHost | null>(null);

/** Used by `<Host>`. Attach the returned ref to the native host view. */
export function useTextInputHostRef() {
  return useRef<NativeViewWrapper | null>(null);
}

/**
 * Lends the host's native view and focus tracking to the fields it hosts, at any depth.
 *
 * A field inside a nested host uses the inner one, which is also what the hit
 * test reports. Presented content is the exception: a field inside a `BottomSheet`
 * or `Popover` is nested in the React tree but not in the host's view, so it
 * registers a view the touch never lands on.
 */
export function TextInputHostProvider({
  hostRef,
  children,
}: {
  hostRef: RefObject<NativeViewWrapper | null>;
  children: React.ReactNode;
}) {
  const tracking = useTextInputFocusTracking(hostFocusHandlers);
  const host = useMemo(() => ({ hostRef, tracking }), [hostRef, tracking]);
  return <TextInputHostContext.Provider value={host}>{children}</TextInputHostContext.Provider>;
}

function addField(instance: HostInstance, field: HostedField, tracking: TextInputFocusTracking) {
  let entry = hosts.get(instance);
  if (!entry) {
    entry = { tracking, mounted: new Set(), focused: new Set(), lastFocused: null };
    hosts.set(instance, entry);
    tracking.register(instance);
  }
  entry.mounted.add(field);
}

function removeField(instance: HostInstance, field: HostedField) {
  const entry = hosts.get(instance);
  if (!entry) {
    return;
  }
  entry.mounted.delete(field);
  if (entry.lastFocused === field) {
    entry.lastFocused = null;
  }
  // A field can unmount while it still holds focus.
  if (entry.focused.delete(field) && entry.focused.size === 0) {
    entry.tracking.setIsFocused(instance, false);
  }
  if (entry.mounted.size === 0) {
    // Leaving a stale focused instance behind makes `ScrollView` swallow the
    // first tap of every gesture.
    entry.tracking.setIsFocused(instance, false);
    entry.tracking.unregister(instance);
    hosts.delete(instance);
  }
}

function setFieldFocused(instance: HostInstance, field: HostedField, focused: boolean) {
  const entry = hosts.get(instance);
  if (!entry) {
    return;
  }
  if (focused) {
    entry.focused.add(field);
    entry.lastFocused = field;
  } else {
    entry.focused.delete(field);
  }
  // Two fields swapping focus emit independent events that can arrive in either
  // order, so the host stays focused while any of its fields is.
  entry.tracking.setIsFocused(instance, entry.focused.size > 0);
}

/**
 * Used by hosted text fields. Joins React Native's keyboard coordination through
 * the surrounding host, and returns the ref to attach to the native view plus
 * the focus handler to wire to its focus event. The app's own ref and callback
 * keep working.
 */
export function useHostedTextInput<T extends TextInputHandle>(
  ref: Ref<T> | undefined,
  onFocusChange: ((focused: boolean) => void) | undefined,
  options?: {
    /**
     * Blur the field when it unmounts. SwiftUI only: `blur` there affects just this field, while
     * the Compose handler clears focus for whichever component currently holds it in the host.
     */
    blurOnUnmount?: boolean;
  }
) {
  const host = useContext(TextInputHostContext);
  const nativeRef = useRef<T | null>(null);
  const hostInstance = useRef<HostInstance | null>(null);
  // An `autoFocus` field can report focus before its registration effect runs.
  const focusBeforeRegistered = useRef<boolean | null>(null);
  // Last focus state this field reported, so unmount only blurs a field that holds focus.
  const isFocused = useRef(false);

  // Identifies this field to its host, and lets the host act on it.
  const field = useMemo<HostedField>(
    () => ({
      focus: () => callHandle(nativeRef.current, 'focus'),
      blur: () => callHandle(nativeRef.current, 'blur'),
    }),
    []
  );

  // Blur before React removes the field's native views: a field left first responder while its
  // row is deleted makes UIKit assert ("refused to resign"), and every native teardown hook runs
  // too late to clear SwiftUI's `@FocusState`. https://github.com/expo/expo/issues/49348
  const blurOnUnmount = options?.blurOnUnmount ?? false;
  useLayoutEffect(() => {
    if (!blurOnUnmount) {
      return;
    }
    return () => {
      if (isFocused.current) {
        callHandle(nativeRef.current, 'blur');
      }
    };
  }, [blurOnUnmount]);

  useEffect(() => {
    // Resolved here rather than during render: the host's ref is attached by the
    // time a hosted field's effects run.
    const instance = host?.hostRef.current?.getNativeRef?.() ?? null;
    hostInstance.current = instance;
    if (!host || !instance) {
      return;
    }
    addField(instance, field, host.tracking);
    if (focusBeforeRegistered.current != null) {
      setFieldFocused(instance, field, focusBeforeRegistered.current);
      focusBeforeRegistered.current = null;
    }
    return () => {
      removeField(instance, field);
      hostInstance.current = null;
    };
  }, [host, field]);

  return {
    ref: useMergeRefs(ref, nativeRef),
    onFocusChange: useCallback(
      (focused: boolean) => {
        isFocused.current = focused;
        if (hostInstance.current) {
          setFieldFocused(hostInstance.current, field, focused);
        } else {
          focusBeforeRegistered.current = focused;
        }
        onFocusChange?.(focused);
      },
      [field, onFocusChange]
    ),
  };
}

/**
 * Calls one of the field's imperative view functions. They are async functions,
 * so a rejection would otherwise surface as an unhandled rejection inside React
 * Native's touch handling.
 */
function callHandle(handle: TextInputHandle | null, method: 'focus' | 'blur') {
  const call = handle?.[method];
  if (typeof call !== 'function') {
    return;
  }
  try {
    const result = call.call(handle);
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      (result as Promise<unknown>).catch(() => {});
    }
  } catch {
    // A field whose native view has gone cannot be focused or blurred.
  }
}
