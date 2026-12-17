'use client';

import { use } from 'react';

import { usePreviewInfo } from '../link/preview/PreviewRouteContext';
import type { UrlObject } from './getRouteInfoFromState';
import { RouteInfoContext, RouteInfoFieldContexts, type RouteInfoFields } from './routeInfoContext';

const defaultPreviewFields: RouteInfoFields = { pathname: '', segments: [], params: {} };

export function useRouteInfoField<Field extends keyof RouteInfoFields>(
  field: Field
): RouteInfoFields[Field] {
  const preview = usePreviewInfo();
  if (preview.isPreview) {
    const previewFields: Partial<RouteInfoFields> = preview;
    return previewFields[field] ?? defaultPreviewFields[field];
  }
  return use(RouteInfoFieldContexts[field]);
}

export function useRouteInfo(): UrlObject {
  const routeInfo = use(RouteInfoContext);
  const { isPreview, segments, params, pathname } = usePreviewInfo();
  if (isPreview) {
    return {
      pathname: pathname ?? '',
      segments: segments ?? [],
      unstable_globalHref: '',
      params: params ?? {},
      searchParams: new URLSearchParams(),
      pathnameWithParams: pathname ?? '',
      isIndex: false,
    };
  }
  return routeInfo;
}
