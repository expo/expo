const PREVIOUS_SCREEN_VISIBLE_PRESENTATIONS = [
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
export function getSheetRouteKeys(
  { index, routes }: { index: number; routes: readonly { key: string }[] },
  descriptors: Record<string, { options: { presentation?: string } } | undefined>
): string[] {
  let sheetKeys: string[] = [];
  let hasModalBelow = false;

  routes.slice(0, index + 1).forEach(({ key }, routeIndex) => {
    const presentation =
      descriptors[key]?.options.presentation ?? (hasModalBelow ? 'modal' : 'card');
    const isSheet = routeIndex > 0 && PREVIOUS_SCREEN_VISIBLE_PRESENTATIONS.includes(presentation);

    sheetKeys = isSheet ? [...sheetKeys, key] : [];
    hasModalBelow ||= presentation !== 'card';
  });

  return sheetKeys;
}
