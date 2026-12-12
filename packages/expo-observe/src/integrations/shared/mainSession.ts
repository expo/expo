import AppMetrics, { type Session } from '../../app-metrics';

// Holds the last main session object for the life of the JS runtime. The main
// session is a shared object. When nothing in JS references it, the garbage
// collector can free its JS object between navigations, and on Android the
// next `getMainSession()` then throws "Cannot return shared object: its
// JavaScript instance is no longer available". Keeping a reference here keeps
// that object alive. See https://github.com/expo/expo/issues/52795.
let mainSession: Session | null = null;

/**
 * Returns the main session, or `null` when it can't be read and no session was
 * read before. The navigation integrations call this from listeners that
 * nothing awaits, so a throw would surface as an unhandled promise rejection
 * on every navigation. The metric is dropped instead.
 */
export function getMainSession(): Session | null {
  try {
    mainSession = AppMetrics.getMainSession();
  } catch (error) {
    if (__DEV__) {
      console.warn(
        '[expo-observe] Could not read the main session. The navigation metric is dropped.',
        error
      );
    }
  }
  return mainSession;
}
