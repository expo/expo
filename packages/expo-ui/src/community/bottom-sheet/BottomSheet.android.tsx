import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Host } from '../../jetpack-compose/Host';
import { ModalBottomSheet, type ModalBottomSheetRef } from '../../jetpack-compose/ModalBottomSheet';
import { RNHostView } from '../../jetpack-compose/RNHostView';
import { fillMaxHeight, height } from '../../jetpack-compose/modifiers';
import { BottomSheetContext, BottomSheetInternalContext } from './context';
import { SheetScrollContextReset } from './scrollContextReset';
import type { BottomSheetMethods, BottomSheetProps } from './types';
import { parseSnapPoint } from './types';

export { useBottomSheet } from './context';

function extractBackgroundColor(
  backgroundStyle: BottomSheetProps['backgroundStyle']
): string | undefined {
  if (!backgroundStyle) return undefined;
  return (StyleSheet.flatten(backgroundStyle) as any)?.backgroundColor;
}

// Material3's ModalBottomSheet only has partial and expanded states, so a single snap point can't be
// an anchor. Sizing the content to it makes the expanded state stop there. Compose still limits the
// height to the space above the keyboard.
function getContentModifiers(snapPoints: BottomSheetProps['snapPoints']) {
  if (snapPoints?.length !== 1) return undefined;
  const { type, value } = parseSnapPoint(snapPoints[0]!);
  return [type === 'fraction' ? fillMaxHeight(value) : height(value)];
}

function findNearestSnapPointIndex(
  snapPoints: BottomSheetProps['snapPoints'],
  position: string | number
): number {
  if (!snapPoints || snapPoints.length === 0) return 0;

  const parsedTarget = parseSnapPoint(position);
  let nearestIndex = 0;
  let nearestDistance = Infinity;

  snapPoints.forEach((snapPoint, index) => {
    const parsedSnapPoint = parseSnapPoint(snapPoint);
    if (parsedSnapPoint.type !== parsedTarget.type) return;

    const distance = Math.abs(parsedSnapPoint.value - parsedTarget.value);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  });

  if (nearestDistance !== Infinity) {
    return nearestIndex;
  }

  return typeof position === 'number' ? snapPoints.length - 1 : 0;
}

/**
 * Android implementation of `BottomSheet` using Material3 ModalBottomSheet.
 *
 * @remarks A single snap point sets the content height, and the sheet has only an expanded state.
 * Two or more snap points map to two states: `snapToIndex(0)` maps to partially expanded (~50%),
 * and `snapToIndex(lastIndex)` maps to fully expanded.
 */
export function BottomSheet(props: BottomSheetProps) {
  const {
    ref,
    snapPoints: snapPointsProp,
    index: indexProp = 0,
    onChange,
    onClose,
    onDismiss,
    enablePanDownToClose = false,
    enableDynamicSizing = true,
    handleComponent,
    backgroundStyle,
    modifiers,
    contentWindowInsets,
    children,
  } = props;
  const { width } = useWindowDimensions();

  const hasMultipleSnapPoints = snapPointsProp != null && snapPointsProp.length > 1;
  const fitToContents = enableDynamicSizing && (!snapPointsProp || snapPointsProp.length === 0);
  const skipPartially = fitToContents || !hasMultipleSnapPoints;
  const maxIndex = snapPointsProp ? snapPointsProp.length - 1 : 0;
  const containerColor = extractBackgroundColor(backgroundStyle);
  const internalContextValue = useMemo(() => ({ fitToContents }), [fitToContents]);
  const clampIndex = useCallback(
    (index: number) => Math.min(Math.max(index, 0), maxIndex),
    [maxIndex]
  );

  const [isOpen, setIsOpen] = useState(indexProp >= 0);
  // Ref mirrors isOpen for use in snapToIndex without adding it as a useMemo dep
  // (adding isOpen to deps would recreate methods on every open/close, destabilizing context)
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const pendingIndexRef = useRef(indexProp >= 0 ? clampIndex(indexProp) : null);
  const sheetRef = useRef<ModalBottomSheetRef>(null);
  // Guards fireCloseCallbacks against double-firing when programmatic hide and
  // a native onDismissRequest race (e.g. swipe-dismiss during auto-close).
  const closedRef = useRef(indexProp < 0);

  // Stable callback refs
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const fireCloseCallbacks = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    onCloseRef.current?.();
    onDismissRef.current?.();
    onChangeRef.current?.(-1);
  }, []);

  // Sync with external index prop changes
  useEffect(() => {
    if (indexProp === -1) {
      pendingIndexRef.current = null;
      setIsOpen(false);
      fireCloseCallbacks();
    } else if (indexProp >= 0) {
      closedRef.current = false;
      setIsOpen(true);
    }
  }, [indexProp, fireCloseCallbacks]);

  useEffect(() => {
    const requestedIndex = indexProp >= 0 ? indexProp : pendingIndexRef.current;
    if (requestedIndex == null) return;
    pendingIndexRef.current = clampIndex(requestedIndex);
  }, [indexProp, clampIndex]);

  const handleDismiss = useCallback(() => {
    setIsOpen(false);
    fireCloseCallbacks();
  }, [fireCloseCallbacks]);

  const methods: BottomSheetMethods = useMemo(() => {
    const snapToIndex = (index: number) => {
      if (index === -1) {
        sheetRef.current?.hide().then(() => {
          setIsOpen(false);
          pendingIndexRef.current = null;
          fireCloseCallbacks();
        });
        return;
      }
      const clampedIndex = clampIndex(index);
      pendingIndexRef.current = clampedIndex;
      closedRef.current = false;
      if (!isOpenRef.current) {
        setIsOpen(true);
      } else if (hasMultipleSnapPoints) {
        // Native ModalBottomSheet has two states: partial (~50%) and expanded (full).
        // Map index 0 → partialExpand(), last index → expand().
        if (clampedIndex === maxIndex) {
          sheetRef.current?.expand();
        } else {
          sheetRef.current?.partialExpand();
        }
        pendingIndexRef.current = null;
      }
      onChangeRef.current?.(clampedIndex);
    };

    const close = () => {
      sheetRef.current?.hide().then(() => {
        setIsOpen(false);
        pendingIndexRef.current = null;
        fireCloseCallbacks();
      });
    };

    return {
      snapToIndex,
      snapToPosition: (position: string | number) =>
        snapToIndex(findNearestSnapPointIndex(snapPointsProp, position)),
      expand: () => snapToIndex(maxIndex),
      collapse: () => snapToIndex(0),
      close,
      forceClose: close,
      present: () => snapToIndex(0),
      dismiss: close,
    };
  }, [clampIndex, maxIndex, hasMultipleSnapPoints, fireCloseCallbacks, snapPointsProp]);

  useImperativeHandle(ref, () => methods, [methods]);

  if (!isOpen) {
    return (
      <BottomSheetInternalContext.Provider value={internalContextValue}>
        <BottomSheetContext.Provider value={methods}>{null}</BottomSheetContext.Provider>
      </BottomSheetInternalContext.Provider>
    );
  }

  return (
    <BottomSheetInternalContext.Provider value={internalContextValue}>
      <BottomSheetContext.Provider value={methods}>
        {/* Fill the parent, so `removeClippedSubviews` doesn't detach a zero-height host. */}
        <Host style={{ position: 'absolute', top: 0, bottom: 0, width }} pointerEvents="none">
          <ModalBottomSheet
            ref={sheetRef}
            onDismissRequest={handleDismiss}
            skipPartiallyExpanded={skipPartially}
            initialFullyExpanded={hasMultipleSnapPoints && pendingIndexRef.current === maxIndex}
            showDragHandle={handleComponent !== null}
            sheetGesturesEnabled={enablePanDownToClose}
            containerColor={containerColor}
            modifiers={modifiers}
            contentWindowInsets={contentWindowInsets}
            properties={{
              shouldDismissOnBackPress: enablePanDownToClose,
              shouldDismissOnClickOutside: enablePanDownToClose,
            }}>
            <RNHostView
              matchContents={fitToContents}
              modifiers={getContentModifiers(snapPointsProp)}>
              {/* With matchContents, RNHostView lays the hosted view out at its own size, so `width` gives it
                  the sheet width while its height stays content-sized. Otherwise flexGrow:1 + height:0
                  (flex-basis 0) fills RNHostView's measured height without inheriting the scrollable
                  child's content height, which would block scrolling to the end. */}
              <View style={fitToContents ? { width } : { flexGrow: 1, height: 0 }}>
                <SheetScrollContextReset>{children}</SheetScrollContextReset>
              </View>
            </RNHostView>
          </ModalBottomSheet>
        </Host>
      </BottomSheetContext.Provider>
    </BottomSheetInternalContext.Provider>
  );
}
