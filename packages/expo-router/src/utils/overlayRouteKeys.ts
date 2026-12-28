const OVERLAY_PRESENTATIONS = [
  'modal',
  'pageSheet',
  'formSheet',
  'transparentModal',
  'containedTransparentModal',
];

/**
 * Returns the keys of the routes at the top of a stack that leave the screen below them visible.
 *
 * @internal
 */
export function getOverlayRouteKeys(
  { index, routes }: { index: number; routes: readonly { key: string }[] },
  descriptors: Record<string, { options: { presentation?: string } } | undefined>
): string[] {
  let overlayKeys: string[] = [];
  let hasModalBelow = false;

  routes.slice(0, index + 1).forEach(({ key }, routeIndex) => {
    const presentation =
      descriptors[key]?.options.presentation ?? (hasModalBelow ? 'modal' : 'card');
    const isOverlay = routeIndex > 0 && OVERLAY_PRESENTATIONS.includes(presentation);

    overlayKeys = isOverlay ? [...overlayKeys, key] : [];
    hasModalBelow ||= presentation !== 'card';
  });

  return overlayKeys;
}
