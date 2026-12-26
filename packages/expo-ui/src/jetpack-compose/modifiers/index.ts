import { type ColorValue } from 'react-native';

import { type AnimatedValue, type AnimationSpec } from './animation';
import { createModifier, createModifierWithEventListener } from './createModifier';
export { type ExpoModifier, type ModifierConfig } from '../../types';
export {
  animated,
  spring,
  tween,
  snap,
  keyframes,
  type AnimationSpec,
  type AnimatedValue,
} from './animation';

export type Alignment =
  // 2D Alignments
  | 'topStart'
  | 'topCenter'
  | 'topEnd'
  | 'centerStart'
  | 'center'
  | 'centerEnd'
  | 'bottomStart'
  | 'bottomCenter'
  | 'bottomEnd'
  // 1D Alignments Vertically
  | 'top'
  | 'centerVertically'
  | 'bottom'
  // 1D Alignments Horizontally
  | 'start'
  | 'centerHorizontally'
  | 'end';

/**
 * Applies equal padding on all sides.
 * @param all - Padding value in dp.
 */
export const paddingAll = (all: number) => createModifier('paddingAll', { all });

/**
 * Applies padding with individual values for each side.
 * @param start - Left padding in dp (or right in RTL).
 * @param top - Top padding in dp.
 * @param end - Right padding in dp (or left in RTL).
 * @param bottom - Bottom padding in dp.
 */
export const padding = (start: number, top: number, end: number, bottom: number) =>
  createModifier('padding', { start, top, end, bottom });

// =============================================================================
// Size Modifiers
// =============================================================================

/**
 * Sets exact width and height.
 * @param width - Width in dp.
 * @param height - Height in dp.
 */
export const size = (width: number, height: number) => createModifier('size', { width, height });

/**
 * Fills the maximum available size.
 * @param fraction - Fraction of max size (0.0 to 1.0). Default is 1.0.
 */
export const fillMaxSize = (fraction?: number) => createModifier('fillMaxSize', { fraction });

/**
 * Fills the maximum available width.
 * @param fraction - Fraction of max width (0.0 to 1.0). Default is 1.0.
 */
export const fillMaxWidth = (fraction?: number) => createModifier('fillMaxWidth', { fraction });

/**
 * Fills the maximum available height.
 * @param fraction - Fraction of max height (0.0 to 1.0). Default is 1.0.
 */
export const fillMaxHeight = (fraction?: number) => createModifier('fillMaxHeight', { fraction });

/**
 * Intrinsic width values for the `width` modifier. `Min` is the smallest width at which the content
 * still draws correctly, and `Max` is the width the content needs when nothing limits it.
 */
export const IntrinsicSize = { Min: 'min', Max: 'max' } as const;
export type IntrinsicSize = (typeof IntrinsicSize)[keyof typeof IntrinsicSize];

/**
 * Sets the width of the view to an exact value, or to the minimum or maximum intrinsic width of its
 * content. The incoming constraints can still make the view narrower or wider than that width.
 * @param value - Width in dp, or an `IntrinsicSize`. `IntrinsicSize.Min` uses the minimum intrinsic
 * width, the smallest width at which the content still draws correctly (for a text, its widest word).
 * `IntrinsicSize.Max` uses the maximum intrinsic width, the width the content needs when nothing
 * limits it (for a text, a single line).
 * @see [Compose `width(IntrinsicSize)` modifier](https://developer.android.com/reference/kotlin/androidx/compose/foundation/layout/width.modifier#(androidx.compose.ui.Modifier).width(androidx.compose.foundation.layout.IntrinsicSize))
 * @see [Intrinsic measurements in Compose layouts](https://developer.android.com/develop/ui/compose/layouts/intrinsic-measurements)
 */
export const width = (value: number | IntrinsicSize) => createModifier('width', { width: value });

/**
 * Sets the exact height of the view.
 * @param value - Height in dp.
 */
export const height = (value: number) => createModifier('height', { height: value });

/**
 * Constrain the size of the wrapped layout only when it would be
 * otherwise unconstrained: the `minWidth` and `minHeight` constraints
 * are only applied when the incoming corresponding constraint is `0`.
 * @param options.minWidth - Minimum width in dp.
 * @param options.minHeight - Minimum height in dp.
 * @see [Compose `defaultMinSize` modifier](https://developer.android.com/reference/kotlin/androidx/compose/ui/Modifier#%28androidx.compose.ui.Modifier%29.defaultMinSize%28androidx.compose.ui.unit.Dp%2Candroidx.compose.ui.unit.Dp%29)
 */
export const defaultMinSize = (options: { minWidth?: number; minHeight?: number }) =>
  createModifier('defaultMinSize', options);

/**
 * Wraps the width to the content size.
 * @param alignment - Optional horizontal alignment ('start', 'centerHorizontally', 'end').
 */
export const wrapContentWidth = (alignment?: 'start' | 'centerHorizontally' | 'end') =>
  createModifier('wrapContentWidth', alignment ? { alignment } : {});

/**
 * Wraps the height to the content size.
 * @param alignment - Optional vertical alignment ('top', 'centerVertically', 'bottom').
 */
export const wrapContentHeight = (alignment?: 'top' | 'centerVertically' | 'bottom') =>
  createModifier('wrapContentHeight', alignment ? { alignment } : {});

// =============================================================================
// Inset Modifiers
// =============================================================================

/**
 * Adds padding to avoid the software keyboard (IME).
 * When the keyboard is visible, padding is added to keep content above it.
 */
export const imePadding = () => createModifier('imePadding');

/**
 * Adds padding to avoid the status bar.
 * On a `ModalBottomSheet`, it keeps the whole sheet below the status bar instead of only its content.
 */
export const statusBarsPadding = () => createModifier('statusBarsPadding');

// =============================================================================
// Position Modifiers
// =============================================================================

/**
 * Offsets the view from its natural position.
 * @param x - Horizontal offset in dp.
 * @param y - Vertical offset in dp.
 */
export const offset = (x: number, y: number) => createModifier('offset', { x, y });

// =============================================================================
// Appearance Modifiers
// =============================================================================

/**
 * Sets the background color.
 * Pass an `animationSpec` to smoothly animate between colors when the prop changes (backed by `animateColorAsState`).
 * @param color - A color string (hex, e.g., `'#FF0000'`).
 * @param options.animationSpec - Optional spec — animate between color changes.
 */
export const background = (color: ColorValue, options?: { animationSpec?: AnimationSpec }) =>
  createModifier('background', { color, animationSpec: options?.animationSpec });

/**
 * Adds a border around the view.
 * @param borderWidth - Border width in dp.
 * @param borderColor - Border color string (hex).
 */
export const border = (borderWidth: number, borderColor: ColorValue) =>
  createModifier('border', { borderWidth, borderColor });

/**
 * Adds a shadow/elevation effect.
 * @param elevation - Shadow elevation in dp.
 */
export const shadow = (elevation: number) => createModifier('shadow', { elevation });

/**
 * Options for the `dropShadow` and `innerShadow` modifiers.
 */
export type ShadowConfig = {
  /** Blur radius of the shadow in dp. */
  radius?: number;
  /** Amount to expand (positive) or contract (negative) the shadow geometry in dp. */
  spread?: number;
  /** Shadow color string (hex). Defaults to black. */
  color?: ColorValue;
  /** Horizontal offset of the shadow in dp. */
  offsetX?: number;
  /** Vertical offset of the shadow in dp. */
  offsetY?: number;
  /** Shadow opacity, from 0.0 to 1.0. */
  alpha?: number;
};

/**
 * Draws a shadow behind the view with control over the blur radius, spread, offset, and color. Unlike
 * `shadow`, it does not require an elevation value.
 * @param shape - The shape of the shadow, for example `Shapes.RoundedCorner(16)` or `Shapes.Circle`.
 * @param config - Options that control the shadow's appearance.
 */
export const dropShadow = (shape: BuiltinShape, config: ShadowConfig = {}) =>
  createModifier('dropShadow', { shape, ...config });

/**
 * Draws a shadow inside the view to create an inset effect. The view's `background` must come before
 * this modifier for the shadow to render.
 * @param shape - The shape of the shadow, for example `Shapes.RoundedCorner(16)` or `Shapes.Circle`.
 * @param config - Options that control the shadow's appearance.
 */
export const innerShadow = (shape: BuiltinShape, config: ShadowConfig = {}) =>
  createModifier('innerShadow', { shape, ...config });

/**
 * Sets the opacity/alpha of the view.
 * @param alpha - Opacity value (0.0 to 1.0).
 */
export const alpha = (alpha: number) => createModifier('alpha', { alpha });

/**
 * A blur radius at one position of a blur gradient.
 */
export type BlurStop = {
  /** Position in the gradient, from 0 to 1. */
  fraction: number;
  /** Blur radius in dp at `fraction`. */
  radius: number;
};

/**
 * A position within the blurred view, in dp from the top-left corner.
 */
export type DpOffset = {
  x: number;
  y: number;
};

/**
 * Strategy that the `blur` modifier uses to render pixels outside the view bounds.
 * `rectangle` clips the blur to the view bounds. `unbounded` lets the blur extend past them.
 */
export type BlurredEdgeTreatment = 'rectangle' | 'unbounded';

/**
 * Blur radius configuration for the `blur` modifier. Create it with the `BlurRadiusSpec` factories.
 */
export type BlurRadiusSpec =
  | { type: 'uniform'; radius: number }
  | { type: 'verticalGradient'; startRadius: number; endRadius: number }
  | { type: 'verticalGradient'; stops: BlurStop[] }
  | { type: 'horizontalGradient'; startRadius: number; endRadius: number }
  | { type: 'horizontalGradient'; stops: BlurStop[] }
  | {
      type: 'linearGradient';
      start: DpOffset;
      end: DpOffset;
      startRadius: number;
      endRadius: number;
    }
  | { type: 'linearGradient'; start: DpOffset; end: DpOffset; stops: BlurStop[] }
  | {
      type: 'radialGradient';
      startRadius: number;
      endRadius: number;
      center?: DpOffset;
      fallOffRadius?: number;
    }
  | { type: 'radialGradient'; stops: BlurStop[]; center?: DpOffset; fallOffRadius?: number };

/**
 * Factories for a `BlurRadiusSpec`, which sets a blur radius that can change across the view.
 * They mirror Compose's `BlurRadiusSpec` companion functions. All lengths are in dp.
 *
 * A gradient takes 2 to 16 stops, and radii must not be negative. `blur` throws an error
 * otherwise. Compose limits a gradient radius to 150 pixels.
 *
 * @example
 * ```tsx
 * blur(BlurRadiusSpec.verticalGradient(0, 24))
 * blur(BlurRadiusSpec.verticalGradient([{ fraction: 0, radius: 24 }, { fraction: 0.6, radius: 0 }]))
 * blur(BlurRadiusSpec.radialGradient(0, 16))
 * ```
 */
export const BlurRadiusSpec = {
  /**
   * The same blur radius across the view.
   */
  uniform: (radius: number): BlurRadiusSpec => ({ type: 'uniform', radius }),
  /**
   * A blur gradient from the top (`startRadius`) to the bottom (`endRadius`), or along `stops`.
   */
  verticalGradient: (
    ...args: [startRadius: number, endRadius: number] | [stops: BlurStop[]]
  ): BlurRadiusSpec =>
    Array.isArray(args[0])
      ? { type: 'verticalGradient', stops: args[0] }
      : { type: 'verticalGradient', startRadius: args[0], endRadius: args[1] as number },
  /**
   * A blur gradient from the left (`startRadius`) to the right (`endRadius`), or along `stops`.
   */
  horizontalGradient: (
    ...args: [startRadius: number, endRadius: number] | [stops: BlurStop[]]
  ): BlurRadiusSpec =>
    Array.isArray(args[0])
      ? { type: 'horizontalGradient', stops: args[0] }
      : { type: 'horizontalGradient', startRadius: args[0], endRadius: args[1] as number },
  /**
   * A blur gradient along the line from `start` to `end`.
   */
  linearGradient: (
    start: DpOffset,
    end: DpOffset,
    ...args: [startRadius: number, endRadius: number] | [stops: BlurStop[]]
  ): BlurRadiusSpec =>
    Array.isArray(args[0])
      ? { type: 'linearGradient', start, end, stops: args[0] }
      : {
          type: 'linearGradient',
          start,
          end,
          startRadius: args[0],
          endRadius: args[1] as number,
        },
  /**
   * A blur gradient from `center` outward. `fallOffRadius` is the distance from `center` where the
   * blur reaches the end radius. `center` defaults to the center of the view. `fallOffRadius`
   * defaults to half of the smaller side of the view.
   */
  radialGradient: (
    ...args:
      | [startRadius: number, endRadius: number, center?: DpOffset, fallOffRadius?: number]
      | [stops: BlurStop[], center?: DpOffset, fallOffRadius?: number]
  ): BlurRadiusSpec =>
    Array.isArray(args[0])
      ? {
          type: 'radialGradient',
          stops: args[0],
          center: args[1] as DpOffset | undefined,
          fallOffRadius: args[2] as number | undefined,
        }
      : {
          type: 'radialGradient',
          startRadius: args[0],
          endRadius: args[1] as number,
          center: args[2] as DpOffset | undefined,
          fallOffRadius: args[3] as number | undefined,
        },
};

// Compose throws an IllegalArgumentException for these values, which crashes the app.
function assertValidBlurRadiusSpec(spec: BlurRadiusSpec) {
  const name = `BlurRadiusSpec.${spec.type}`;
  if ('stops' in spec && (spec.stops.length < 2 || spec.stops.length > 16)) {
    const count = spec.stops.length === 1 ? '1 stop' : `${spec.stops.length} stops`;
    throw new Error(
      `${name} received ${count}. Jetpack Compose requires 2 to 16 stops for a gradient blur. Pass between 2 and 16 BlurStop values.`
    );
  }
  const radii =
    'radius' in spec
      ? [spec.radius]
      : 'startRadius' in spec
        ? [spec.startRadius, spec.endRadius]
        : [];
  const negativeRadius = radii.find((radius) => radius < 0);
  if (negativeRadius !== undefined) {
    throw new Error(
      `${name} received a negative radius (${negativeRadius}). Jetpack Compose does not accept a negative blur radius. Pass a radius of 0 or more.`
    );
  }
  if (spec.type === 'radialGradient' && spec.fallOffRadius != null && !(spec.fallOffRadius > 0)) {
    throw new Error(
      `${name} received a fallOffRadius of ${spec.fallOffRadius}. Jetpack Compose requires a fallOffRadius greater than 0. Pass a positive value, or leave it out to use half of the smaller side of the view.`
    );
  }
}

/**
 * Applies a blur effect.
 *
 * Pass a `BlurRadiusSpec` to change the blur radius across the view, for example a progressive
 * blur that fades out from the top. The modifier blurs the content of the view, not the content
 * behind it.
 *
 * > **Note:** A uniform blur requires Android 12 (API level 31) or later. A gradient blur requires
 * > Android 13 (API level 33) or later. On earlier versions, the content does not blur.
 *
 * @param radius - Blur radius in dp, or a `BlurRadiusSpec`.
 * @param edgeTreatment - How to render pixels outside the view bounds. Defaults to `'rectangle'`.
 * @param alpha - Opacity of the blurred content, from 0 to 1. Applies only when `radius` is a
 * `BlurRadiusSpec`. Defaults to `1`.
 */
export const blur = (
  radius: number | BlurRadiusSpec,
  edgeTreatment?: BlurredEdgeTreatment,
  alpha?: number
) => {
  if (typeof radius === 'number') {
    return createModifier('blur', { radius, edgeTreatment });
  }
  assertValidBlurRadiusSpec(radius);
  return createModifier('blur', { blurRadiusSpec: radius, edgeTreatment, alpha });
};

/**
 * Adds rounded corners to the component.
 *
 * > **Note:** Works only inside Android widgets built with `expo-widgets`, on Android 12 (API level 31) and later.
 *
 * Jetpack Compose has no exact equivalent of Glance's `cornerRadius`, so Expo UI ignores this
 * modifier. Use `clip(Shapes.RoundedCorner(radius))` to round corners in an app.
 * @param radius - Corner radius in dp.
 */
export const cornerRadius = (radius: number) => createModifier('cornerRadius', { radius });

// =============================================================================
// Transform Modifiers
// =============================================================================

/**
 * Rotates the view.
 * @param degrees - Rotation angle in degrees.
 */
export const rotate = (degrees: number) => createModifier('rotate', { degrees });

/**
 * Applies a graphics layer transformation with animation support.
 * @param params - Transform and visual effect parameters.
 * @see [Compose graphicsLayer documentation](https://developer.android.com/develop/ui/compose/graphics/draw/modifiers).
 */
export const graphicsLayer = (params: {
  /** Rotation around the X axis in degrees. */
  rotationX?: number | AnimatedValue;
  /** Rotation around the Y axis in degrees. */
  rotationY?: number | AnimatedValue;
  /** Rotation around the Z axis in degrees. */
  rotationZ?: number | AnimatedValue;
  /** Horizontal scale factor (1.0 = no change). */
  scaleX?: number | AnimatedValue;
  /** Vertical scale factor (1.0 = no change). */
  scaleY?: number | AnimatedValue;
  /** Opacity (0.0 = transparent, 1.0 = opaque). */
  alpha?: number | AnimatedValue;
  /** Horizontal translation in dp. */
  translationX?: number | AnimatedValue;
  /** Vertical translation in dp. */
  translationY?: number | AnimatedValue;
  /** Distance from the camera in dp. Affects 3D rotation perspective. */
  cameraDistance?: number;
  /** Shadow elevation in dp. */
  shadowElevation?: number | AnimatedValue;
  /** Horizontal pivot point for transforms (0.0 = left, 0.5 = center, 1.0 = right). */
  transformOriginX?: number;
  /** Vertical pivot point for transforms (0.0 = top, 0.5 = center, 1.0 = bottom). */
  transformOriginY?: number;
  /** Whether to clip content to the shape. */
  clip?: boolean;
  /** Shape for clipping and shadow. Uses the same shapes as the `clip` modifier. */
  shape?: BuiltinShape;
  /** Color of the ambient shadow. */
  ambientShadowColor?: ColorValue;
  /** Color of the spot shadow. */
  spotShadowColor?: ColorValue;
  /** Compositing strategy: 'auto', 'offscreen', or 'modulate'. */
  compositingStrategy?: 'auto' | 'offscreen' | 'modulate';
}) => createModifier('graphicsLayer', params);

/**
 * Sets the z-index for layering.
 * @param index - Z-index value.
 */
export const zIndex = (index: number) => createModifier('zIndex', { index });

// =============================================================================
// Animation Modifiers
// =============================================================================

/**
 * Animates size changes with spring animation.
 * @param dampingRatio - Spring damping ratio. Default is `DampingRatioNoBouncy`.
 * @param stiffness - Spring stiffness. Default is `StiffnessMedium`.
 */
export const animateContentSize = (dampingRatio?: number, stiffness?: number) =>
  createModifier('animateContentSize', { dampingRatio, stiffness });

// =============================================================================
// Scope-dependent Modifiers
// =============================================================================

/**
 * Sets the weight for flexible sizing in Row or Column.
 * Only works when used inside Row or Column.
 * @param weight - Weight value (relative to siblings).
 */
export const weight = (weight: number) => createModifier('weight', { weight });

/**
 * Aligns the view within its container.
 */
export const align = (alignment: Alignment) => createModifier('align', { alignment });

/**
 * Makes the view match the parent Box size.
 * Only works when used inside Box.
 */
export const matchParentSize = () => createModifier('matchParentSize');

/**
 * Marks a composable as the anchor for an `ExposedDropdownMenuBox`.
 * Only works when used inside `ExposedDropdownMenuBox`.
 * @param type - Anchor type, matching Compose's `ExposedDropdownMenuAnchorType`. Defaults to `'primaryNotEditable'`.
 * - `'primaryNotEditable'`: a read-only text field — taps toggle the menu, and the menu popup is a
 *   focusable window.
 * - `'primaryEditable'`: an editable text field (autocomplete) — taps focus the field for typing, and
 *   the menu popup is created non-focusable so the field keeps window focus (cursor rendering and IME
 *   key events keep working) while the menu is open.
 * - `'secondaryEditable'`: a secondary element of an editable text field, such as its trailing icon —
 *   taps toggle the menu without moving focus away from the field.
 * @param enabled - Whether the anchor is enabled. Defaults to `true`.
 */
export const menuAnchor = (
  type?: 'primaryNotEditable' | 'primaryEditable' | 'secondaryEditable',
  enabled?: boolean
) =>
  createModifier('menuAnchor', {
    ...(type && { type }),
    ...(typeof enabled === 'boolean' && { enabled }),
  });

// =============================================================================
// Interaction Modifiers
// =============================================================================

/**
 * Makes the view clickable.
 * @param handler - Function to call when clicked.
 * @param options - Optional configuration.
 * @param options.indication - Whether to show a ripple indication. Defaults to `true`.
 */
export const clickable = (handler: () => void, options?: { indication?: boolean }) =>
  createModifierWithEventListener('clickable', handler, {
    indication: options?.indication ?? true,
  });

/**
 * Makes the view respond to both click and long-click gestures.
 * Wraps Compose's `Modifier.combinedClickable`. Useful for triggering a `DropdownMenu`
 * on long-press while keeping a separate short-press action.
 * @param handlers.onClick - Function to call on a short tap.
 * @param handlers.onLongClick - Function to call on a long press.
 * @param options - Optional configuration.
 * @param options.indication - Whether to show a ripple indication. Defaults to `true`.
 */
export const combinedClickable = (
  handlers: { onClick?: () => void; onLongClick?: () => void },
  options?: { indication?: boolean }
) =>
  createModifierWithEventListener(
    'combinedClickable',
    (params: { event: 'click' | 'longClick' }) => {
      if (params.event === 'click') {
        handlers.onClick?.();
      } else if (params.event === 'longClick') {
        handlers.onLongClick?.();
      }
    },
    { indication: options?.indication ?? true }
  );

/**
 * Makes the view selectable, like a radio button row.
 * @param selected - Whether the item is currently selected.
 * @param handler - Function to call when the item is clicked.
 * @param role - Optional semantic role for accessibility: 'radioButton', 'checkbox', 'switch', or 'tab'.
 */
export const selectable = (
  selected: boolean,
  handler: () => void,
  role?: 'radioButton' | 'checkbox' | 'switch' | 'tab'
) => createModifierWithEventListener('selectable', handler, { selected, role });

/**
 * Marks a column/row as a selectable group for accessibility.
 * Screen readers will treat the children as a group of selectable items.
 */
export const selectableGroup = () => createModifier('selectableGroup');

/**
 * Makes the view toggleable with accessibility semantics.
 * Use this to make a row containing a checkbox or switch tappable as a whole.
 * @param value - The current toggle state.
 * @param handler - Function to call when toggled.
 * @param options - Optional configuration.
 * @param options.role - The semantic role for accessibility: `'checkbox'`, `'radioButton'`,
 * `'switch'`, or `'tab'`.
 * @param options.enabled - Whether the view responds to input and is reported as enabled to
 * accessibility services. Defaults to `true`.
 */
export const toggleable = (
  value: boolean,
  handler: () => void,
  options?: { role?: 'checkbox' | 'radioButton' | 'switch' | 'tab'; enabled?: boolean }
) =>
  createModifierWithEventListener('toggleable', handler, {
    value,
    role: options?.role,
    enabled: options?.enabled,
  });

// =============================================================================
// Lifecycle Modifiers
// =============================================================================

/**
 * Calls the handler when the composable's visibility changes (for example, enters or leaves the viewport in a lazy list).
 * @param handler - Function called with `true` when visible, `false` when not.
 * @param options - Optional configuration.
 * @param options.minDurationMs - Minimum duration in ms before the callback fires. Default is 0.
 * @param options.minFractionVisible - Fraction of the view that must be visible (0.0 to 1.0). Default is 1.0.
 */
export const onVisibilityChanged = (
  handler: (isVisible: boolean) => void,
  options?: { minDurationMs?: number; minFractionVisible?: number }
) =>
  createModifierWithEventListener(
    'onVisibilityChanged',
    (params: { isVisible: boolean }) => handler(params.isVisible),
    {
      minDurationMs: options?.minDurationMs,
      minFractionVisible: options?.minFractionVisible,
    }
  );

/**
 * Calls the handler whenever the composable's measured size changes. Sizes are in dp.
 * @param handler - Function called with the new size.
 */
export const onSizeChanged = (handler: (size: { width: number; height: number }) => void) =>
  createModifierWithEventListener('onSizeChanged', (size: { width: number; height: number }) =>
    handler(size)
  );

/**
 * Calls the handler whenever the composable is positioned, with its position and size.
 * `x` and `y` are relative to the window. All values are in dp.
 * @param handler - Function called with the new layout.
 */
export const onGloballyPositioned = (
  handler: (layout: { x: number; y: number; width: number; height: number }) => void
) =>
  createModifierWithEventListener(
    'onGloballyPositioned',
    (layout: { x: number; y: number; width: number; height: number }) => handler(layout)
  );

// =============================================================================
// Utility Modifiers
// =============================================================================

/**
 * Sets the test ID for testing frameworks.
 * @param tag - Test ID string.
 */
export const testID = (tag: string) => createModifier('testID', { testID: tag });

/**
 * Options for the `semantics` modifier.
 */
export type SemanticsConfig = {
  /**
   * An autofill hint, such as `'email'` or `'password'`.
   */
  contentType?: string;
  /**
   * What accessibility services such as TalkBack announce for the element. Useful when the visible
   * content does not read well aloud, as with an abbreviation or a glyph.
   */
  contentDescription?: string;
  /**
   * Hides this element from accessibility services without removing its semantics for tests.
   * @default false
   */
  hideFromAccessibility?: boolean;
};

/**
 * Applies semantic properties. Wraps `Modifier.semantics { ... }`.
 */
export const semantics = (params: SemanticsConfig) => createModifier('semantics', params);

// =============================================================================
// Clip Modifier & Shapes
// =============================================================================

type MaterialShapeName =
  | 'cookie4Sided'
  | 'cookie6Sided'
  | 'cookie7Sided'
  | 'cookie9Sided'
  | 'cookie12Sided'
  | 'clover4Leaf'
  | 'clover8Leaf'
  | 'softBurst'
  | 'boom'
  | 'oval'
  | 'pill'
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'sunny'
  | 'verySunny'
  | 'fan'
  | 'pixelCircle'
  | 'pixelTriangle'
  | 'ghostish'
  | 'bun'
  | 'heart'
  | 'arch'
  | 'slanted'
  | 'puffy'
  | 'puffyDiamond';

type CornerRadii = {
  topStart?: number;
  topEnd?: number;
  bottomStart?: number;
  bottomEnd?: number;
};

/**
 * Built-in Jetpack Compose shape for the clip modifier.
 */
export type BuiltinShape =
  | { type: 'rectangle' }
  | { type: 'circle' }
  | {
      type: 'roundedCorner';
      radius?: number;
      topStart?: number;
      topEnd?: number;
      bottomStart?: number;
      bottomEnd?: number;
    }
  | {
      type: 'cutCorner';
      radius?: number;
      topStart?: number;
      topEnd?: number;
      bottomStart?: number;
      bottomEnd?: number;
    }
  | { type: 'material'; name: MaterialShapeName };

const material = (name: MaterialShapeName): BuiltinShape => ({ type: 'material', name });

/**
 * Predefined shapes for use with the `clip` modifier.
 *
 * @example
 * ```tsx
 * clip(Shapes.Circle)
 * clip(Shapes.RoundedCorner(16))
 * clip(Shapes.RoundedCorner({ topStart: 8, bottomEnd: 16 }))
 * clip(Shapes.Material.Heart)
 * ```
 */
export const Shapes = {
  Rectangle: { type: 'rectangle' } as BuiltinShape,
  Circle: { type: 'circle' } as BuiltinShape,
  RoundedCorner: (params: number | CornerRadii): BuiltinShape =>
    typeof params === 'number'
      ? { type: 'roundedCorner', radius: params }
      : { type: 'roundedCorner', ...params },
  CutCorner: (params: number | CornerRadii): BuiltinShape =>
    typeof params === 'number'
      ? { type: 'cutCorner', radius: params }
      : { type: 'cutCorner', ...params },
  Material: {
    Cookie4Sided: material('cookie4Sided'),
    Cookie6Sided: material('cookie6Sided'),
    Cookie7Sided: material('cookie7Sided'),
    Cookie9Sided: material('cookie9Sided'),
    Cookie12Sided: material('cookie12Sided'),
    Clover4Leaf: material('clover4Leaf'),
    Clover8Leaf: material('clover8Leaf'),
    SoftBurst: material('softBurst'),
    Boom: material('boom'),
    Oval: material('oval'),
    Pill: material('pill'),
    Triangle: material('triangle'),
    Diamond: material('diamond'),
    Pentagon: material('pentagon'),
    Sunny: material('sunny'),
    VerySunny: material('verySunny'),
    Fan: material('fan'),
    PixelCircle: material('pixelCircle'),
    PixelTriangle: material('pixelTriangle'),
    Ghostish: material('ghostish'),
    Bun: material('bun'),
    Heart: material('heart'),
    Arch: material('arch'),
    Slanted: material('slanted'),
    Puffy: material('puffy'),
    PuffyDiamond: material('puffyDiamond'),
  },
};

/**
 * Clips the view to a built-in Jetpack Compose shape.
 * @param shape - A shape from `Shapes`, e.g. `Shapes.Circle` or `Shapes.Material.Heart`.
 */
export const clip = (shape: BuiltinShape) => createModifier('clip', { shape });

/**
 * Clips a carousel item's mask to the given shape, so the item keeps its shape while the
 * carousel masks it. Wraps Compose's `CarouselItemScope.maskClip`.
 *
 * A carousel reveals each item through a mask, so a plain `clip` on the item loses its
 * corners as the item squeezes into a peek. Clipping the mask itself keeps them.
 *
 * Only works on a child of a Carousel component. Like `clip`, it only affects what is
 * drawn after it in the modifier chain, so place it before `background`.
 *
 * @example
 * ```tsx
 * modifiers={[size(300, 200), maskClip(Shapes.RoundedCorner(28)), background('#6200EE')]}
 * ```
 */
export const maskClip = (shape: BuiltinShape) => createModifier('maskClip', { shape });

// =============================================================================
// Scroll Modifiers
// =============================================================================

/**
 * Makes the view vertically scrollable.
 * Wraps `Modifier.verticalScroll(rememberScrollState())`.
 * Use on a Column to create a non-lazy scrollable container.
 */
export const verticalScroll = () => createModifier('verticalScroll');

/**
 * Makes the view horizontally scrollable.
 * Wraps `Modifier.horizontalScroll(rememberScrollState())`.
 * Use on a Row to create a non-lazy scrollable container.
 */
export const horizontalScroll = () => createModifier('horizontalScroll');

/**
 * Hides the keyboard and clears focus when the user starts to drag the scrollable content.
 *
 * When used with `verticalScroll()` or `horizontalScroll()` modifier, it must be placed
 * before them in the modifier list.
 *
 * @example
 * ```tsx
 * modifiers={[scrollDismissesKeyboard(), verticalScroll()]}
 * ```
 */
export const scrollDismissesKeyboard = () => createModifier('scrollDismissesKeyboard');

export { createModifier, createModifierWithEventListener } from './createModifier';
export { createViewModifierEventListener } from './utils';
export * from './widgets';
