'use client';

import { createContext, type Context, type PropsWithChildren } from 'react';

import { defaultRouteInfo, type UrlObject } from './getRouteInfoFromState';

export const RouteInfoContext = createContext(defaultRouteInfo);

export type RouteInfoFields = Pick<UrlObject, 'pathname' | 'segments' | 'params'>;

export const RouteInfoFieldContexts: {
  [Field in keyof RouteInfoFields]: Context<RouteInfoFields[Field]>;
} = {
  pathname: createContext(defaultRouteInfo.pathname),
  segments: createContext(defaultRouteInfo.segments),
  params: createContext(defaultRouteInfo.params),
};

export function RouteInfoProvider({ value, children }: PropsWithChildren<{ value: UrlObject }>) {
  return (
    <RouteInfoContext value={value}>
      <RouteInfoFieldContexts.pathname value={value.pathname}>
        <RouteInfoFieldContexts.segments value={value.segments}>
          <RouteInfoFieldContexts.params value={value.params}>
            {children}
          </RouteInfoFieldContexts.params>
        </RouteInfoFieldContexts.segments>
      </RouteInfoFieldContexts.pathname>
    </RouteInfoContext>
  );
}
