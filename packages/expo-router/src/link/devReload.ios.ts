import { requireOptionalNativeModule } from 'expo';
import * as Linking from 'expo-linking';
import { use, useEffect } from 'react';

import { RouteInfoContext } from '../global-state/routeInfoContext';

type ExpoRouterModule = {
  getReloadURL(appURL: string): string | null;
  setReloadURL(appURL: string, url: string): void;
};

function getExpoRouterModule() {
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }
  return requireOptionalNativeModule<ExpoRouterModule>('ExpoRouter');
}

let appURL: string | undefined;

function getAppURL() {
  appURL ??= Linking.createURL('/');
  return appURL;
}

/** The route the app was on before a development reload, or `null` on the app process's first launch. */
export function getDevReloadURL(): string | null {
  return getExpoRouterModule()?.getReloadURL(getAppURL()) ?? null;
}

export function DevReloadURLRecorder() {
  const { pathnameWithParams } = use(RouteInfoContext);

  useEffect(() => {
    getExpoRouterModule()?.setReloadURL(getAppURL(), pathnameWithParams);
  }, [pathnameWithParams]);

  return null;
}
