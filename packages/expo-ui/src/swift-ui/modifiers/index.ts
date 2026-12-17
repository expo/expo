/**
 * Core modifier factory and type definitions for SwiftUI view modifiers.
 * This system allows both built-in and 3rd party modifiers to use the same API.
 */

import { requireNativeModule } from 'expo';

import { animation } from './animation/index';
import { background } from './background';
import { containerBackground } from './containerBackground';
import { containerShape } from './containerShape';
import { contentShape } from './contentShape';
import {
  createModifier,
  createModifierWithEventListener,
  type ModifierConfig,
} from './createModifier';
import { datePickerStyle } from './datePickerStyle';
import { environment } from './environment';
import { gaugeStyle } from './gaugeStyle';
import { onHingeChange } from './hingeObservation';
import { progressViewStyle } from './progressViewStyle';
import { onScrollPhaseChange, useScrollGeometryChange } from './scrollObservation';
import { id, scrollPosition } from './scrollPosition';
import { resolveShapeStyle, type ShapeStyle } from './shapeStyle';
import {
  symbolEffect,
  type ContentTransitionSymbolEffect,
  type SymbolEffectOptions,
} from './symbolEffect';
import { flattenOptions } from './symbolEffectOptions';
import type { Color } from './types';
import { activityBackgroundTint, widgetAccentedRenderingMode, widgetURL } from './widgets';

const ExpoUI = requireNativeModule('ExpoUI');

// =============================================================================
// Built-in Modifier Functions
// =============================================================================

/**
 * Sets the spacing between adjacent sections.
 * @param spacing - The spacing to apply.
 * @platform ios 17.0+
 */
export const listSectionSpacing = (spacing: 'default' | 'compact' | number) => {
  if (typeof spacing === 'number') {
    return createModifier('listSectionSpacing', {
      spacing: 'custom',
      value: spacing,
    });
  }

  return createModifier('listSectionSpacing', { spacing });
};

/**
 * Applies corner radius to a view.
 * @param radius - The corner radius value.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/cornerradius(_:antialiased:)).
 */
export const cornerRadius = (radius: number) => createModifier('cornerRadius', { radius });

/**
 * Adds a shadow to a view.
 * @param params - The shadow parameters: `radius`, offset (`x`, `y`) and `color`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/SwiftUI/View/shadow(color:radius:x:y:)).
 */
export const shadow = (params: { radius: number; x?: number; y?: number; color?: Color }) =>
  createModifier('shadow', params);

/**
 * The geometry properties copied from the source view by `matchedGeometryEffect`.
 * `'frame'` combines both `'position'` and `'size'`.
 */
export type MatchedGeometryPropertiesValue = 'frame' | 'position' | 'size';

/**
 * Adds a matched geometry effect to a view.
 * @param id - The id of the view.
 * @param namespaceId - The namespace id of the view. Use Namespace component to create a namespace.
 * @param options - Optional parameters of the effect.
 * @param options.properties - Which geometry properties to copy from the source view. Defaults to `'frame'`.
 * @param options.anchor - The unit point of this view aligned with the source view's geometry. Defaults to `'center'`.
 * @param options.isSource - Whether this view is the source of the geometry. Only one view per id should be the source. Defaults to `true`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/matchedgeometryeffect(id:in:properties:anchor:issource:)).
 */
export const matchedGeometryEffect = (
  id: string,
  namespaceId: string,
  options?: {
    properties?: MatchedGeometryPropertiesValue;
    anchor?: UnitPointValue;
    isSource?: boolean;
  }
) => createModifier('matchedGeometryEffect', { id, namespaceId, ...options });

/**
 * Isolates the geometry (e.g. position and size) of the view from its parent view.
 *
 * @example
 * ```tsx
 * <VStack modifiers={[animation(Animation.spring(), isBusy)]}>
 *   {isBusy ? <Text>Working…</Text> : null}
 *   <Button label="Check now" modifiers={[geometryGroup()]} />
 * </VStack>
 * ```
 *
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/geometrygroup()).
 */
export const geometryGroup = () => createModifier('geometryGroup', {});

/**
 * The alignment of a view inside the frame that `frame()` creates.
 * Most values have no visible effect when the frame is the same size as the view.
 */
export type FrameAlignment =
  | 'center'
  | 'leading'
  | 'trailing'
  | 'top'
  | 'bottom'
  | 'topLeading'
  | 'topTrailing'
  | 'bottomLeading'
  | 'bottomTrailing';

/**
 * Positions this view within an invisible frame with the specified size.
 * @param params - The fixed frame parameters: `width`, `height` and `alignment`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/SwiftUI/View/frame(width:height:alignment:)).
 */
export function frame(params: {
  width?: number;
  height?: number;
  alignment?: FrameAlignment;
}): ModifierConfig;
/**
 * Positions this view within an invisible frame having the specified size constraints.
 * @param params - The flexible frame parameters: `minWidth`, `idealWidth`, `maxWidth`, `minHeight`, `idealHeight`, `maxHeight` and `alignment`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/frame(minwidth:idealwidth:maxwidth:minheight:idealheight:maxheight:alignment:)).
 */
export function frame(params: {
  minWidth?: number;
  idealWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  idealHeight?: number;
  maxHeight?: number;
  alignment?: FrameAlignment;
}): ModifierConfig;
export function frame(params: {
  width?: number;
  height?: number;
  minWidth?: number;
  idealWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  idealHeight?: number;
  maxHeight?: number;
  alignment?: FrameAlignment;
}): ModifierConfig {
  if (__DEV__) {
    const { width, height, alignment: _alignment, ...flexible } = params;
    const ignored = Object.keys(flexible).filter(
      (key) => flexible[key as keyof typeof flexible] !== undefined
    );
    if ((width !== undefined || height !== undefined) && ignored.length > 0) {
      console.warn(
        `frame() ignores ${ignored.join(', ')} because width or height is also set. ` +
          'SwiftUI applies fixed and flexible frames as separate modifiers. ' +
          'Split the values into two calls, for example [frame({ height: 50 }), frame({ maxWidth: Infinity })].'
      );
    }
  }
  return createModifier('frame', params);
}

/**
 * Positions this view within an invisible frame with a size relative to the nearest container.
 * @param params - The content relative frame parameters: `axes`, `count`, `span`, `spacing` and `alignment`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/SwiftUI/View/containerRelativeFrame(_:alignment:)).
 * @platform ios 17.0+
 * @platform tvos 17.0+
 */
export const containerRelativeFrame = (params: {
  axes: 'horizontal' | 'vertical' | 'both';
  count?: number;
  span?: number;
  spacing?: number;
  alignment?:
    | 'center'
    | 'leading'
    | 'trailing'
    | 'top'
    | 'bottom'
    | 'topLeading'
    | 'topTrailing'
    | 'bottomLeading'
    | 'bottomTrailing';
}) => createModifier('containerRelativeFrame', params);

/**
 * Sets padding on a view.
 * Supports individual edges or shorthand properties. Every edge accepts a length in points or
 * `'default'` to apply the system default padding to that edge. Edges set by a specific property
 * take precedence over the shorthand ones, and unspecified edges get no padding.
 * Calling it without parameters applies the system default padding to all edges.
 * @param params - The padding parameters: `top`, `bottom`, `leading`, `trailing`, `horizontal`, `vertical` and `all`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/SwiftUI/View/padding(_:_:)).
 * @example
 * ```tsx
 * // The system default padding on top, 12 points on the sides, nothing at the bottom.
 * <Text modifiers={[padding({ top: 'default', horizontal: 12 })]}>Hello</Text>
 * ```
 */
export const padding = (params?: {
  top?: number | 'default';
  bottom?: number | 'default';
  leading?: number | 'default';
  trailing?: number | 'default';
  horizontal?: number | 'default';
  vertical?: number | 'default';
  all?: number | 'default';
}) => createModifier('padding', params);

/**
 * Controls fixed size behavior.
 * @param params - Whether the view should use its ideal width or height.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/fixedsize()).
 */
export const fixedSize = (params?: { horizontal?: boolean; vertical?: boolean }) =>
  createModifier('fixedSize', params);

/**
 * Allows a view to ignore safe area constraints.
 * @param params - The safe area regions to ignore and the edges to expand into.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/ignoressafearea(_:edges:)).
 */
export const ignoreSafeArea = (params?: {
  regions?: 'all' | 'container' | 'keyboard';
  edges?: 'all' | 'top' | 'bottom' | 'leading' | 'trailing' | 'horizontal' | 'vertical';
}) => createModifier('ignoreSafeArea', params);

/**
 * Adds a tap gesture recognizer.
 * @param handler - Function to call when tapped.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/ontapgesture(count:perform:)).
 */
export const onTapGesture = (handler: () => void) =>
  createModifierWithEventListener('onTapGesture', handler);

/**
 * Adds a long press gesture recognizer.
 * @param handler - Function to call when long pressed.
 * @param minimumDuration - Minimum duration for long press (default: 0.5s)
 */
export const onLongPressGesture = (handler: () => void, minimumDuration?: number) =>
  createModifierWithEventListener('onLongPressGesture', handler, {
    minimumDuration: minimumDuration ?? 0.5,
  });

/**
 * Adds an onAppear modifier that calls a function when the view appears.
 * @param handler - Function to call when the view appears.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/onappear(perform:)).
 */
export const onAppear = (handler: () => void) =>
  createModifierWithEventListener('onAppear', handler);

/**
 * Adds an onDisappear modifier that calls a function when the view disappears.
 * @param handler - Function to call when the view disappears.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/ondisappear(perform:)).
 */
export const onDisappear = (handler: () => void) =>
  createModifierWithEventListener('onDisappear', handler);

/**
 * Calls the handler whenever the view's geometry changes, with its position and size.
 * `x` and `y` are in the global coordinate space (relative to the window); all values are in points.
 * @param handler - Function called with the new frame.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/ongeometrychange(for:of:action:)).
 */
export const onGeometryChange = (
  handler: (frame: { x: number; y: number; width: number; height: number }) => void
) =>
  createModifierWithEventListener(
    'onGeometryChange',
    (frame: { x: number; y: number; width: number; height: number }) => handler(frame)
  );

/**
 * Marks a view as refreshable. Adds pull-to-refresh functionality.
 * @param handler - Async function to call when refresh is triggered.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/refreshable(action:)).
 */
export const refreshable = (handler: () => Promise<void>) =>
  createModifierWithEventListener('refreshable', async (args: { id: string }) => {
    try {
      await handler();
    } finally {
      await ExpoUI.completeRefresh(args.id);
    }
  });

// Note: Complex gesture modifiers like onDragGesture are not available
// in the modifier system. Use component-level props instead.

/**
 * Sets the opacity of a view.
 * @param value - Opacity value between 0 and 1.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/opacity(_:)).
 */
export const opacity = (value: number) => createModifier('opacity', { value });

/**
 * Clips the view to a specific shape.
 * @param shape - The clipping shape.
 * @param cornerRadius - Corner radius for rounded rectangle (default: 8)
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/clipshape(_:style:)).
 */
export const clipShape = (
  shape:
    | 'rectangle'
    | 'circle'
    | 'capsule'
    | 'ellipse'
    | 'roundedRectangle'
    | 'containerRelativeShape',
  cornerRadius?: number
) => createModifier('clipShape', { shape, cornerRadius });

/**
 * The parameters of the `border` modifier.
 */
export type BorderParams =
  | {
      /**
       * The style painted along the border. No border is drawn when the style is not available on
       * the running platform, unlike `strokeBorder`, which falls back to the foreground style.
       */
      content: ShapeStyle;
      /** The border width. @default 1 */
      width?: number;
    }
  | {
      /**
       * @deprecated Use `content`, which takes any `ShapeStyle` and not only a color.
       */
      color: Color;
      /** The border width. @default 1 */
      width?: number;
    };

/**
 * Adds a border to a view.
 * @param params - The border parameters. The style painted along the border, and its width.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/border(_:width:)).
 */
export const border = (params: BorderParams) =>
  createModifier('border', {
    content: resolveShapeStyle('content' in params ? params.content : params.color),
    width: params.width,
  });

/**
 * The characteristics of a stroke that traces a path.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/strokestyle).
 */
export type StrokeStyle = {
  /** The width of the stroked line. @default 1 */
  lineWidth?: number;
  /** The endpoint style of a line segment. @default 'butt' */
  lineCap?: 'butt' | 'round' | 'square';
  /** The join type where line segments meet. @default 'miter' */
  lineJoin?: 'miter' | 'round' | 'bevel';
  /** The limit past which a miter join is replaced by a bevel. @default 10 */
  miterLimit?: number;
  /** The lengths of alternating painted and unpainted segments. An empty array draws a solid line. @default [] */
  dash?: number[];
  /** How far into the dash pattern the line starts. @default 0 */
  dashPhase?: number;
};

/**
 * Strokes an inset border along the view's shape.
 * @param params - The stroke parameters. The style painted along the stroke (omit for the foreground style), the stroke style, antialiased, shape and cornerRadius.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/insettableshape/strokeborder(_:style:antialiased:)).
 */
export const strokeBorder = (params: {
  /** The style painted along the stroke. Omit to use the foreground style. */
  content?: ShapeStyle;
  /**
   * @deprecated Use `content`, which takes any `ShapeStyle` and not only a color.
   */
  color?: Color;
  style?: StrokeStyle;
  antialiased?: boolean;
  shape?:
    | 'rectangle'
    | 'circle'
    | 'capsule'
    | 'ellipse'
    | 'roundedRectangle'
    | 'containerRelativeShape';
  cornerRadius?: number;
}) => {
  const { content, color, ...rest } = params;
  const shapeStyle = content ?? color;
  return createModifier('strokeBorder', {
    ...rest,
    content: shapeStyle === undefined ? undefined : resolveShapeStyle(shapeStyle),
  });
};

/**
 * Applies scaling transformation.
 * @param scale - Uniform scale factor (1.0 = normal size), or an object with separate `x` and `y` scale factors.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scaleeffect(_:anchor:)).
 */
export const scaleEffect = (scale: number | { x: number; y: number }) =>
  createModifier('scaleEffect', typeof scale === 'number' ? { x: scale, y: scale } : scale);

/**
 * Applies rotation transformation.
 * @param angle - Rotation angle in degrees.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/rotationeffect(_:anchor:)).
 */
export const rotationEffect = (angle: number) => createModifier('rotationEffect', { angle });

/**
 * Applies a 3D rotation transformation.
 * @param params - The rotation parameters: `angle` (in degrees), `axis` (x, y, z), and `perspective`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/rotation3deffect(_:axis:anchor:anchorz:perspective:)).
 */
export const rotation3DEffect = (params: {
  angle: number;
  axis?: { x?: number; y?: number; z?: number };
  perspective?: number;
}) =>
  createModifier('rotation3DEffect', {
    angle: params.angle,
    axisX: params.axis?.x ?? 0,
    axisY: params.axis?.y ?? 0,
    axisZ: params.axis?.z ?? 0,
    perspective: params.perspective ?? 1,
  });

/**
 * Applies an offset (translation) to a view.
 * @param params - The offset parameters: `x` and `y`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/offset(x:y:)).
 */
export const offset = (params: { x?: number; y?: number }) => createModifier('offset', params);

/**
 * Sets the foreground color/tint of a view.
 * @param color - The foreground color (hex string).
 * @deprecated Use `foregroundStyle` instead.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/foregroundcolor(_:)).
 */
export const foregroundColor = (color: Color) => createModifier('foregroundColor', { color });

/**
 * Sets the foreground style of a view with comprehensive styling options.
 *
 * Replaces the deprecated `foregroundColor` modifier with enhanced capabilities including
 * colors, gradients, and semantic hierarchical styles that adapt to system appearance.
 *
 * @param style - The foreground style configuration. Can be:
 *
 * **Simple Color (`Color`):**
 * - Hex colors: `'#FF0000'`, `'#RGB'`, `'#RRGGBB'`, `'#AARRGGBB'`
 * - Named colors: `'red'`, `'blue'`, `'green'`, and so on.
 * - React Native color values like `PlatformColor('label')`
 *
 * **Explicit Color Object:**
 * ```ts
 * { type: 'color', color: PlatformColor('label') }
 * ```
 *
 * **Hierarchical Styles (Semantic):**
 * Auto-adapting semantic styles that respond to light/dark mode and accessibility settings:
 * ```ts
 * { type: 'hierarchical', style: 'primary' }    // Most prominent (main content, headlines)
 * { type: 'hierarchical', style: 'secondary' }  // Supporting text, subheadlines
 * { type: 'hierarchical', style: 'tertiary' }   // Less important text, captions
 * { type: 'hierarchical', style: 'quaternary' } // Subtle text, disabled states
 * { type: 'hierarchical', style: 'quinary' }    // Most subtle (iOS 16+, fallback to quaternary)
 * ```
 *
 * **Linear Gradient:**
 * ```ts
 * {
 *   type: 'linearGradient',
 *   colors: [PlatformColor('systemPink'), '#0000FF', '#00FF00'],
 *   startPoint: { x: 0, y: 0 },    // Top-left
 *   endPoint: { x: 1, y: 1 }       // Bottom-right
 * }
 * ```
 *
 * **Radial Gradient:**
 * ```ts
 * {
 *   type: 'radialGradient',
 *   colors: [PlatformColor('systemPink'), '#0000FF'],
 *   center: { x: 0.5, y: 0.5 },    // Center of view
 *   startRadius: 0,                // Inner radius
 *   endRadius: 100                 // Outer radius
 * }
 * ```
 *
 * **Angular Gradient (Conic):**
 * ```ts
 * {
 *   type: 'angularGradient',
 *   colors: [PlatformColor('systemPink'), '#00FF00', '#0000FF'],
 *   center: { x: 0.5, y: 0.5 }     // Rotation center
 * }
 * ```
 *
 * @example
 * ```tsx
 * // Simple usage
 * <Text modifiers={[foregroundStyle('#FF0000')]}>Red Text</Text>
 *
 * // Adaptive hierarchical styling
 * <Text modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
 *   Supporting Text
 * </Text>
 *
 * // Linear gradient
 * <Text modifiers={[foregroundStyle({
 *   type: 'linearGradient',
 *   colors: ['#FF6B35', '#F7931E', '#FFD23F'],
 *   startPoint: { x: 0, y: 0 },
 *   endPoint: { x: 1, y: 0 }
 * })]}>
 *   Gradient Text
 * </Text>
 *
 * // Material
 * <Text modifiers={[foregroundStyle({ type: 'material', material: 'regular' })]}>
 *   Text painted with a material
 * </Text>
 * ```
 *
 * @param style - Any [`ShapeStyle`](#shapestyle): a color, a hierarchical style, a material or a gradient.
 * @returns A view modifier that applies the specified foreground style
 * @since iOS 15.0+ (hierarchical quinary requires iOS 16.0+)
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/foregroundstyle(_:)).
 */
export const foregroundStyle = (style: ShapeStyle) =>
  createModifier('foregroundStyle', { style: resolveShapeStyle(style) });

/**
 * Makes text bold.
 * When applied to `Text`, it works on all iOS/tvOS versions. When used on regular views, it requires iOS 16.0+/tvOS 16.0+.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/text/bold()).
 */
export const bold = () => createModifier('bold', {});

/**
 * Makes text italic.
 * When applied to `Text`, it works on all iOS/tvOS versions. When used on regular views, it requires iOS 16.0+/tvOS 16.0+.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/text/italic()).
 */
export const italic = () => createModifier('italic', {});

/**
 * Modifies the fonts of all child views to use fixed-width digits, if possible, while leaving other characters proportionally spaced.
 * When applied to `Text`, modifies the text view's font to use fixed-width digits, while leaving other characters proportionally spaced.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/monospaceddigit()).
 */
export const monospacedDigit = () => createModifier('monospacedDigit', {});

/**
 * Sets the tint of a view.
 * @param tint - Any [`ShapeStyle`](#shapestyle): a color, a hierarchical style, a material, or a gradient.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/tint(_:)).
 */
export const tint = (tint: ShapeStyle) => createModifier('tint', { tint: resolveShapeStyle(tint) });

/**
 * Hides or shows a view.
 * @param hidden - Whether the view should be hidden.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/hidden(_:)).
 */
export const hidden = (hidden: boolean = true) => createModifier('hidden', { hidden });

/**
 * Disables or enables a view.
 * @param disabled - Whether the view should be disabled.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/disabled(_:)).
 */
export const disabled = (disabled: boolean = true) => createModifier('disabled', { disabled });

/**
 * Adds a redaction reason to this view hierarchy, replacing rendered content
 * with placeholders. Useful for skeleton loading states. Maps to SwiftUI's
 * `redacted(reason:)`.
 *
 * `placeholder` redacts the whole subtree; `privacy` and `invalidated` redact
 * only descendants marked `privacySensitive()` or `invalidatableContent()`.
 * Reasons are additive and can be combined in an array; use `unredacted()` to
 * exempt a subtree. The `invalidated` reason requires iOS 17+.
 *
 * @param reasons - The redaction reason or reasons to apply (an empty array applies none). Defaults to `'placeholder'`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/redacted(reason:)).
 */
export const redacted = (
  reasons:
    | 'placeholder'
    | 'privacy'
    | 'invalidated'
    | ('placeholder' | 'privacy' | 'invalidated')[] = 'placeholder'
) =>
  createModifier('redacted', {
    reasons: Array.isArray(reasons) ? reasons : [reasons],
  });

/**
 * Removes any redaction reason inherited from an ancestor `redacted(...)` for
 * this subtree. The counterpart to `redacted`; use it to exempt specific content
 * from a redacted parent. Maps to SwiftUI's `unredacted()`.
 *
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/unredacted()).
 */
export const unredacted = () => createModifier('unredacted', {});

/**
 * Marks the view as containing sensitive, private data, redacted only when the
 * `privacy` redaction reason is applied to an ancestor (for example `redacted('privacy')`).
 * It has no effect on its own and does not auto-redact screenshots. Maps to
 * SwiftUI's `privacySensitive(_:)`.
 *
 * @param sensitive - Whether the view contains sensitive content. Defaults to `true`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/privacysensitive(_:)).
 */
export const privacySensitive = (sensitive: boolean = true) =>
  createModifier('privacySensitive', { sensitive });

/**
 * Marks the view's content as invalidatable. It is restyled with the "pending
 * update" appearance only when the `invalidated` redaction reason is applied to
 * an ancestor (for example `redacted('invalidated')`). Maps to SwiftUI's
 * `invalidatableContent(_:)`.
 *
 * @param invalidatable - Whether the content can be invalidated. Defaults to `true`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/invalidatablecontent(_:)).
 * @platform ios 17.0+
 * @platform tvos 17.0+
 */
export const invalidatableContent = (invalidatable: boolean = true) =>
  createModifier('invalidatableContent', { invalidatable });

/**
 * Sets the z-index (display order) of a view.
 * @param index - The z-index value.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/zindex(_:)).
 */
export const zIndex = (index: number) => createModifier('zIndex', { index });

/**
 * Applies blur to a view.
 * @param radius - The blur radius.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/blur(radius:opaque:)).
 */
export const blur = (radius: number) => createModifier('blur', { radius });

/**
 * Adjusts the brightness of a view.
 * @param amount - Brightness adjustment (-1 to 1).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/brightness(_:)).
 */
export const brightness = (amount: number) => createModifier('brightness', { amount });

/**
 * Adjusts the contrast of a view.
 * @param amount - Contrast multiplier (0 to infinity, 1 = normal).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/contrast(_:)).
 */
export const contrast = (amount: number) => createModifier('contrast', { amount });

/**
 * Adjusts the saturation of a view.
 * @param amount - Saturation multiplier (0 to infinity, 1 = normal).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/saturation(_:)).
 */
export const saturation = (amount: number) => createModifier('saturation', { amount });

/**
 * Applies a hue rotation to a view.
 * @param angle - Hue rotation angle in degrees.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/huerotation(_:)).
 */
export const hueRotation = (angle: number) => createModifier('hueRotation', { angle });

/**
 * Inverts the colors of a view.
 * @param inverted - Whether to invert colors.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/colorinvert()).
 */
export const colorInvert = (inverted: boolean = true) =>
  createModifier('colorInvert', { inverted });

/**
 * Makes a view grayscale.
 * @param amount - Grayscale amount (0 to 1).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/grayscale(_:)).
 */
export const grayscale = (amount: number) => createModifier('grayscale', { amount });

/**
 * Sets the button style for button views.
 * @param style - The button style. `'glass'` and `'glassProminent'` are available on iOS 26+ and tvOS 26+ only.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/buttonstyle(_:)).
 */
export const buttonStyle = (
  style:
    | 'automatic'
    | 'bordered'
    | 'borderedProminent'
    | 'borderless'
    | 'glass'
    | 'glassProminent'
    | 'plain'
) => createModifier('buttonStyle', { style });

/**
 * Sets the border shape used by buttons within this view.
 * @param shape - The button border shape.
 * @param cornerRadius - Corner radius, only used with `'roundedRectangle'`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/buttonbordershape(_:)).
 */
export const buttonBorderShape = (
  shape: 'automatic' | 'capsule' | 'roundedRectangle' | 'circle',
  cornerRadius?: number
) => createModifier('buttonBorderShape', { shape, cornerRadius });

/**
 * Sets the style for toggles within this view.
 * @param style - The toggle style.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/togglestyle(_:)).
 */
export const toggleStyle = (style: 'automatic' | 'switch' | 'button') =>
  createModifier('toggleStyle', { style });

/**
 * Sets the style for menus within this view.
 * @param style - The menu style. Combine `'button'` with `buttonStyle('plain')` and
 * `menuIndicator('hidden')` to render the menu's own label as the entire trigger, without any
 * surrounding button chrome or disclosure chevron.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/menustyle(_:)).
 * @platform ios
 * @platform tvos 17.0+
 */
export const menuStyle = (style: 'automatic' | 'button') => createModifier('menuStyle', { style });

/**
 * Sets the visibility of the menu indicator, the disclosure chevron drawn next to a menu's label.
 * @param visibility - Indicator visibility:
 * - `'automatic'`: platform-default behavior.
 * - `'visible'`: show the indicator.
 * - `'hidden'`: hide the indicator.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/menuindicator(_:)).
 * @platform ios
 * @platform tvos 17.0+
 */
export const menuIndicator = (visibility: 'automatic' | 'visible' | 'hidden') =>
  createModifier('menuIndicator', { visibility });

/**
 * Sets the size of controls within this view.
 * @param size - The control size.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/controlsize(_:)).
 */
export const controlSize = (size: 'mini' | 'small' | 'regular' | 'large' | 'extraLarge') =>
  createModifier('controlSize', { size });

/**
 * Scales SF Symbols within this view relative to the surrounding text, using one of the standard sizes.
 * @param scale - The relative image scale.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/imagescale(_:)).
 */
export const imageScale = (scale: 'small' | 'medium' | 'large') =>
  createModifier('imageScale', { scale });

/**
 * Sets the style for labels within this view.
 * @param style - The label style.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/labelstyle(_:)).
 */
export const labelStyle = (style: 'automatic' | 'iconOnly' | 'titleAndIcon' | 'titleOnly') =>
  createModifier('labelStyle', { style });

/**
 * Hides the labels of any controls contained within this view.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/labelshidden()).
 */
export const labelsHidden = () => createModifier('labelsHidden', {});

/**
 * Sets the text field style for text field views.
 * @param style - The text field style.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/textfieldstyle(_:)).
 */
export const textFieldStyle = (style: 'automatic' | 'plain' | 'roundedBorder') =>
  createModifier('textFieldStyle', { style });

/**
 * Controls how the keyboard is dismissed when scrolling.
 * @param mode - The keyboard dismiss mode.
 * @platform ios 16.0+
 * @platform tvos 16.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrolldismisseskeyboard(_:)).
 */
export const scrollDismissesKeyboard = (
  mode: 'automatic' | 'never' | 'interactively' | 'immediately'
) => createModifier('scrollDismissesKeyboard', { mode });

/**
 * Disables or enables scrolling in scrollable views.
 * @param disabled - Whether scrolling should be disabled (default: true).
 * @platform ios 16.0+
 * @platform tvos 16.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrolldisabled(_:)).
 */
export const scrollDisabled = (disabled: boolean = true) =>
  createModifier('scrollDisabled', { disabled });

/**
 * Sets the preferred color scheme for the nearest enclosing presentation, such as a `BottomSheet`,
 * including its background. The value overrides the device's light or dark appearance for that
 * presentation.
 * @param colorScheme - The preferred color scheme, or `null` to indicate no preference.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/preferredcolorscheme(_:)).
 */
export const preferredColorScheme = (colorScheme: 'light' | 'dark' | null) =>
  createModifier('preferredColorScheme', { colorScheme });

/**
 * Disables or enables clipping of a scrollable view's content to its bounds.
 * Content drawn outside those bounds, such as a shadow or a view scaled up past the edge, is
 * cut off by default and stays visible once clipping is disabled.
 * @param disabled - Whether clipping should be disabled (default: true).
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrollclipdisabled(_:)).
 */
export const scrollClipDisabled = (disabled: boolean = true) =>
  createModifier('scrollClipDisabled', { disabled });

/**
 * Controls the visibility of scroll indicators for scrollable views.
 * Mirrors SwiftUI's `scrollIndicators(_:axes:)` modifier.
 * @param visibility - Indicator visibility:
 * - `'automatic'`: platform-default behavior.
 * - `'visible'`: prefer showing indicators (may still be hidden by the system).
 * - `'hidden'`: prefer hiding indicators (may still be shown by the system).
 * - `'never'`: never show indicators.
 * @param axes - Axes to apply the visibility to. Defaults to `'both'`.
 * @platform ios 16.0+
 * @platform tvos 16.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrollindicators(_:axes:)).
 */
export const scrollIndicators = (
  visibility: 'automatic' | 'visible' | 'hidden' | 'never',
  axes: 'vertical' | 'horizontal' | 'both' = 'both'
) => createModifier('scrollIndicators', { visibility, axes });

/**
 * Sets the style of the scroll edge effect that a scrollable view shows where its content meets
 * a bar, such as a navigation bar or a toolbar.
 * Mirrors SwiftUI's `scrollEdgeEffectStyle(_:for:)` modifier. On versions before iOS 26 it does
 * nothing.
 * @param style - The style of the effect:
 * - `'automatic'`: the system picks the style.
 * - `'hard'`: a bar with a defined edge separates the content.
 * - `'soft'`: the content fades out gradually, without a defined edge.
 * @param edges - The edges where the style applies. Defaults to `'all'`.
 * @platform ios 26.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrolledgeeffectstyle(_:for:)).
 */
export const scrollEdgeEffectStyle = (
  style: 'automatic' | 'hard' | 'soft',
  edges: 'all' | 'top' | 'bottom' | 'leading' | 'trailing' | 'horizontal' | 'vertical' = 'all'
) => createModifier('scrollEdgeEffectStyle', { style, edges });

export type UnitPointValue =
  | 'zero'
  | 'topLeading'
  | 'top'
  | 'topTrailing'
  | 'leading'
  | 'center'
  | 'trailing'
  | 'bottomLeading'
  | 'bottom'
  | 'bottomTrailing';

/**
 * Sets the default anchor point for a scroll view's content.
 * @param anchor - The anchor point for initial scroll position and content size changes, or `null` to reset.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @platform macos 14.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/defaultscrollanchor(_:)).
 */
export const defaultScrollAnchor = (anchor: UnitPointValue | null) =>
  createModifier('defaultScrollAnchor', { anchor });

/**
 * Sets the default anchor point for a scroll view for a specific role.
 * Pass `null` to opt out of a specific role while keeping anchors for other roles.
 * @param anchor - The anchor point, or `null` to opt out of this role.
 * @param role - The scroll anchor role: `'initialOffset'`, `'sizeChanges'`, or `'alignment'`.
 * @platform ios 18.0+
 * @platform tvos 18.0+
 * @platform macos 15.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/defaultscrollanchor(_:for:)).
 */
export const defaultScrollAnchorForRole = (
  anchor: UnitPointValue | null,
  role: 'initialOffset' | 'sizeChanges' | 'alignment'
) => createModifier('defaultScrollAnchorForRole', { anchor, role });

export type ViewAlignedScrollOptions = {
  /**
   * Controls how far the scroll view can move after a swipe. Defaults to `'automatic'`.
   *
   * - `'automatic'`: applies a limit only when the size class is compact along the scroll axis.
   * - `'always'`: applies a limit in every size class.
   * - `'alwaysByFew'`: limits scrolling to a few items. SwiftUI chooses how many.
   * - `'alwaysByOne'`: limits scrolling to one item.
   * - `'never'`: sets no limit on the number of items.
   *
   * On iOS 17, tvOS 17, and macOS 14, `'alwaysByOne'` and `'alwaysByFew'` fall back to `'always'`.
   */
  limitBehavior?: 'automatic' | 'always' | 'alwaysByFew' | 'alwaysByOne' | 'never';
};

/**
 * Configures view-aligned snapping for a scroll view.
 * @param behavior - `'viewAligned'` snaps to individual items in a container marked with `scrollTargetLayout()`.
 * @param options - The `limitBehavior` option controls how far the scroll view advances after a swipe.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @platform macos 14.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrolltargetbehavior(_:)).
 */
export function scrollTargetBehavior(
  behavior: 'viewAligned',
  options?: ViewAlignedScrollOptions
): ModifierConfig;
/**
 * Sets how a scroll view snaps when scrolling ends.
 * @param behavior - `'paging'` snaps at intervals that match the scroll view's size. `'viewAligned'` snaps to
 * individual items in a container marked with `scrollTargetLayout()`.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @platform macos 14.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrolltargetbehavior(_:)).
 */
export function scrollTargetBehavior(behavior: 'paging' | 'viewAligned'): ModifierConfig;
export function scrollTargetBehavior(
  behavior: 'paging' | 'viewAligned',
  options?: ViewAlignedScrollOptions
): ModifierConfig {
  return createModifier('scrollTargetBehavior', { behavior, ...options });
}

/**
 * Marks the children of a layout container as scroll targets. For example, a `ScrollView` with
 * `scrollTargetBehavior('viewAligned')` snaps to individual items in an `HStack`.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @platform macos 14.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrolltargetlayout(isenabled:)).
 */
export const scrollTargetLayout = () => createModifier('scrollTargetLayout', {});

/**
 * Disables the move action for a view in a list.
 * Apply to items within a `ForEach` to prevent them from being moved.
 * @param disabled - Whether moving should be disabled
 * @default true
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/movedisabled(_:)).
 */
export const moveDisabled = (disabled: boolean = true) =>
  createModifier('moveDisabled', { disabled });

/**
 * Disables the delete action for a view in a list.
 * Apply to items within a `ForEach` to prevent them from being deleted.
 * @param disabled - Whether deletion should be disabled
 * @default true
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/deletedisabled(_:)).
 */
export const deleteDisabled = (disabled: boolean = true) =>
  createModifier('deleteDisabled', { disabled });

/**
 * Controls the dismissal behavior of menu actions.
 * @param behavior - The menu action dismiss behavior.
 * @platform ios 16.4+
 * @platform tvos 17.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/menuactiondismissbehavior(_:)).
 */
export const menuActionDismissBehavior = (behavior: 'automatic' | 'disabled' | 'enabled') =>
  createModifier('menuActionDismissBehavior', { behavior });

/**
 * Sets accessibility label for the view.
 * @param label - The accessibility label.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilitylabel(_:)).
 */
export const accessibilityLabel = (label: string) =>
  createModifier('accessibilityLabel', { label });

/**
 * Sets accessibility hint for the view.
 * @param hint - The accessibility hint.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityhint(_:)).
 */
export const accessibilityHint = (hint: string) => createModifier('accessibilityHint', { hint });

/**
 * Sets accessibility value for the view.
 * @param value - The accessibility value.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityvalue(_:)).
 */
export const accessibilityValue = (value: string) =>
  createModifier('accessibilityValue', { value });

/**
 * Sets alternative spoken phrases that Voice Control uses to refer to the view.
 * Each label is read as a `Text` element on iOS. For example, an "End" button
 * might offer "Hang up" so users can trigger it by saying that phrase.
 * @param inputLabels - The spoken phrases that select the view.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityinputlabels(_:)).
 */
export const accessibilityInputLabels = (inputLabels: string[]) =>
  createModifier('accessibilityInputLabels', { inputLabels });

/**
 * Sets an accessibility identifier for the view.
 *
 * Unlike `accessibilityLabel`, this value is for UI testing and is not visible
 * to the user. UI testing tools such as XCUITest read it to locate the view, so
 * prefer a stable, machine-readable identifier here.
 * @param identifier - The accessibility identifier used for UI testing.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityidentifier(_:)).
 */
export const accessibilityIdentifier = (identifier: string) =>
  createModifier('accessibilityIdentifier', { identifier });

/**
 * Marks the view as decoratively-named so VoiceOver and other assistive
 * technologies skip it during element traversal. Useful for hero icons or
 * presentational imagery that's already described by adjacent text.
 *
 * @param hidden - Whether the view should be hidden from accessibility. Defaults to `true`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityhidden(_:)).
 */
export const accessibilityHidden = (hidden: boolean = true) =>
  createModifier('accessibilityHidden', { hidden });

/**
 * Controls how a view's child accessibility elements are exposed, mirroring SwiftUI's
 * `accessibilityElement(children:)`. It creates a new accessibility element (or modifies
 * the existing one) and applies the chosen behavior to the subtree.
 *
 * Complements `accessibilityHidden`, which hides a single leaf, by acting on the whole subtree.
 *
 * @param children - How the child accessibility elements are treated:
 * - `ignore` - hide the children; the new element starts with no properties, so pair it with `accessibilityLabel` (default).
 * - `combine` - merge the children's accessibility properties into the new element.
 * - `contain` - keep the children as accessible elements, grouped in the new element as a container (navigated in order).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityelement(children:)).
 */
export const accessibilityElement = (children: 'ignore' | 'combine' | 'contain' = 'ignore') =>
  createModifier('accessibilityElement', { children });

/**
 * The set of accessibility traits that can be added to or removed from a view
 * with `accessibilityAddTraits` and `accessibilityRemoveTraits`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/accessibilitytraits).
 */
export type AccessibilityTrait =
  | 'isButton'
  | 'isHeader'
  | 'isImage'
  | 'isSelected'
  | 'isLink'
  | 'isModal'
  | 'isSummaryElement'
  | 'updatesFrequently'
  | 'startsMediaSession'
  | 'allowsDirectInteraction'
  | 'causesPageTurn'
  | 'isToggle'
  | 'playsSound'
  | 'isStaticText'
  | 'isSearchField'
  | 'isKeyboardKey'
  | 'isTabBar';

/**
 * Adds the given accessibility traits to the view.
 * @param traits - The accessibility traits to add. `isToggle` and `isTabBar` require iOS 17+ and are ignored on older systems.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityaddtraits(_:)).
 */
export const accessibilityAddTraits = (traits: AccessibilityTrait[]) =>
  createModifier('accessibilityAddTraits', { traits });

/**
 * Removes the given accessibility traits from the view.
 * @param traits - The accessibility traits to remove. `isToggle` and `isTabBar` require iOS 17+ and are ignored on older systems.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/accessibilityremovetraits(_:)).
 */
export const accessibilityRemoveTraits = (traits: AccessibilityTrait[]) =>
  createModifier('accessibilityRemoveTraits', { traits });

/**
 * Sets layout priority for the view.
 * @param priority - Layout priority value.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/layoutpriority(_:)).
 */
export const layoutPriority = (priority: number) => createModifier('layoutPriority', { priority });

/**
 * Applies a mask to the view.
 * @param shape - The masking shape.
 * @param cornerRadius - Corner radius for rounded rectangle (default: `8`).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/mask(_:)).
 */
export const mask = (
  shape:
    | 'rectangle'
    | 'circle'
    | 'capsule'
    | 'ellipse'
    | 'roundedRectangle'
    | 'containerRelativeShape',
  cornerRadius?: number
) => createModifier('mask', { shape, cornerRadius });

/**
 * Overlays another view on top.
 * @param params - Overlay color and alignment.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/overlay(_:alignment:)).
 */
export const overlay = (params: {
  color?: Color;
  alignment?: 'center' | 'top' | 'bottom' | 'leading' | 'trailing';
}) => createModifier('overlay', params);

/**
 * Adds a background behind the view.
 * @param params - Background color and alignment.
 * @deprecated Wraps `background(_:alignment:)`, which SwiftUI deprecated in favor of
 * `background(alignment:content:)`, available since iOS 15. Use the `background` modifier for a
 * plain fill, or the `Background` component when the background has to be a view or needs an
 * alignment.
 */
export const backgroundOverlay = (params: {
  color?: Color;
  alignment?: 'center' | 'top' | 'bottom' | 'leading' | 'trailing';
}) => createModifier('backgroundOverlay', params);

/**
 * Sets aspect ratio constraint.
 * @param params - Optional width/height aspect ratio and content mode.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/aspectratio(_:contentmode:)).
 */
export const aspectRatio = (params: { ratio?: number; contentMode?: 'fit' | 'fill' }) =>
  createModifier('aspectRatio', params);

/**
 * Clips content to bounds.
 * @param clipped - Whether to clip content.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/clipped(antialiased:)).
 */
export const clipped = (clipped: boolean = true) => createModifier('clipped', { clipped });

/**
 * Applies a glass effect to a view.
 * @param params - The glass effect parameters. Variant, interactive, tint and shape.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)).
 */
export const glassEffect = (params?: {
  glass?: {
    variant: 'regular' | 'clear' | 'identity';
    interactive?: boolean;
    tint?: Color;
  };
  shape?:
    | 'circle'
    | 'capsule'
    | 'rectangle'
    | 'ellipse'
    | 'roundedRectangle'
    | 'containerRelativeShape';
  cornerRadius?: number;
}) => createModifier('glassEffect', params);

/**
 * Associates an identity value to Liquid Glass effects defined within a `GlassEffectContainer`.
 * @param id - The id of the glass effect.
 * @param namespaceId - The namespace id of the glass effect. Use Namespace component to create a namespace.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/glasseffectid(_:in:)).
 */
export const glassEffectId = (id: string, namespaceId: string) =>
  createModifier('glassEffectId', {
    id,
    namespaceId,
  });

/**
 * Specifies the visibility of the background for scrollable views within this view.
 * @param visible - The visibility of the background.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/scrollcontentbackground(_:)).
 */
export const scrollContentBackground = (visible: 'automatic' | 'visible' | 'hidden') =>
  createModifier('scrollContentBackground', { visible });

/**
 * Sets the background of a row.
 * @param color - The row color (hex string). For example, `#FF0000`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/listrowbackground(_:)).
 */
export const listRowBackground = (color: Color) => createModifier('listRowBackground', { color });

/**
 * Controls the visibility of the separator for a list row.
 * @param visibility - The visibility to apply.
 * @param edges - The edges where the separator visibility applies.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/listrowseparator(_:edges:)).
 */
export const listRowSeparator = (
  visibility: 'automatic' | 'visible' | 'hidden',
  edges?: 'all' | 'top' | 'bottom'
) => createModifier('listRowSeparator', { visibility, edges });

/**
 * Sets the tint color of the separator for a list row.
 * @param color - The color to apply to the separator (hex string). For example, `#FF0000`. When omitted, the default separator color is used.
 * @param edges - The edges where the separator tint applies.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/listrowseparatortint(_:edges:)).
 */
export const listRowSeparatorTint = (color?: Color, edges?: 'all' | 'top' | 'bottom') =>
  createModifier('listRowSeparatorTint', { color, edges });

/**
 * Sets the vertical spacing between adjacent rows in a list.
 * @param spacing - The spacing value to use. When omitted, the default spacing is used.
 * @platform ios 15.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/listrowspacing(_:)).
 */
export const listRowSpacing = (spacing?: number) => createModifier('listRowSpacing', { spacing });

/**
 * Sets the position of a horizontal alignment guide of this view.
 *
 * Use the `'listRowSeparatorLeading'` guide to set where the separator of a `List` row starts.
 * SwiftUI insets a row separator past a leading `Image`, but not past other leading content, so
 * rows with different leading content get separators that start at different offsets.
 * @param guide - The horizontal alignment guide to set. `'listRowSeparatorLeading'` and
 * `'listRowSeparatorTrailing'` do nothing on tvOS, where SwiftUI does not provide them.
 * @param value - The position of the guide, in points from the leading edge of the view.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/alignmentguide(_:computevalue:)-9mdoh).
 *
 * @example
 * ```tsx
 * <HStack modifiers={[alignmentGuide('listRowSeparatorLeading', 32)]}>
 *   <Text>A</Text>
 *   <Text>The separator starts 32 points from the leading edge</Text>
 * </HStack>
 * ```
 */
export const alignmentGuide = (
  guide: 'leading' | 'center' | 'trailing' | 'listRowSeparatorLeading' | 'listRowSeparatorTrailing',
  value: number
) => createModifier('alignmentGuide', { guide, value });

/**
 * Sets the truncation mode for lines of text that are too long to fit in the available space.
 * @param mode - The truncation mode that specifies where to truncate the text within the text view, if needed.
 * You can truncate at the beginning, middle, or end of the text view.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/truncationmode(_:)).
 */
export const truncationMode = (mode: 'head' | 'middle' | 'tail') =>
  createModifier('truncationMode', { mode });
/**
 * Sets whether text in this view can compress the space between characters when necessary to fit text in a line
 * @default true
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/allowstightening(_:)).
 */
export const allowsTightening = (value: boolean) => createModifier('allowsTightening', { value });
/**
 * Sets the minimum amount that text in this view scales down to fit in the available space.
 *
 * Use this modifier if the text you place in a view doesn't fit and it's okay if the text shrinks
 * to accommodate. For example, a label with a minimum scale factor of `0.5` draws its text in a
 * font size as small as half of the actual font if needed.
 * @param factor - A fraction between `0` and `1` (including `0` and `1`) that specifies the amount
 * of text to draw. For example, a value of `0.5` draws the text in a font size as small as half the
 * actual font if needed.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/minimumscalefactor(_:)).
 */
export const minimumScaleFactor = (factor: number) =>
  createModifier('minimumScaleFactor', { factor });
/**
 * Sets the spacing, or kerning, between characters for the text in this view.
 * @default 0
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/kerning(_:)).
 */
export const kerning = (value?: number) => createModifier('kerning', { value });
/**
 * Sets a transform for the case of the text contained in this view when displayed.
 * @default "lowercase"
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/textcase(_:)).
 */
export const textCase = (value: 'lowercase' | 'uppercase') => createModifier('textCase', { value });

type LinePattern = 'solid' | 'dash' | 'dot' | 'dashDot' | 'dashDotDot';

/**
 * Applies an underline to the text.
 *
 * @param params - Controls whether the underline is visible (`true` to show, `false` to hide).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/underline(_:pattern:color:)).
 */
export const underline = (params: { isActive: boolean; pattern: LinePattern; color?: Color }) =>
  createModifier('underline', params);
/**
 * Applies a strikethrough to the text.
 *
 * @param params - Controls whether the strikethrough is visible (`true` to show, `false` to hide).
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/text/strikethrough(_:color:)).
 */
export const strikethrough = (params: { isActive: boolean; pattern: LinePattern; color?: Color }) =>
  createModifier('strikethrough', params);

/**
 * An alignment position for text along the horizontal axis.
 *
 * @param alignment - A value that you use to align multiple lines of text within a view.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/multilinetextalignment(_:)).
 */
export const multilineTextAlignment = (alignment: 'center' | 'leading' | 'trailing') =>
  createModifier('multilineTextAlignment', { alignment });

/**
 * Controls whether people can select text within this view.
 * @param value - Enable selection
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/textselection(_:)).
 */
export const textSelection = (value: boolean) => createModifier('textSelection', { value });
/**
 * The distance in points between the bottom of one line fragment and the top of the next.
 * @param value - The amount of space between the bottom of one line and the top of the next line in points. This value is always nonnegative. Otherwise, the default value will be used.
 * @param params - Pass `textStyle` to scale the spacing with the user's Dynamic Type setting, relative to that text style.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/linespacing(_:)).
 */
export const lineSpacing = (value: number, params?: { textStyle?: FontTextStyle }) =>
  createModifier('lineSpacing', { value, ...params });
/**
 * Sets the total line height for text in this view.
 * @param value - The line height in points.
 * @platform ios 26.0+
 * @platform macos 26.0+
 * @platform tvos 26.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/lineheight(_:)).
 */
export const lineHeight = (value: number) => createModifier('lineHeight', { value });
/**
 * Sets the line limit for text in the view.
 *
 * Four variants matching SwiftUI:
 * - `lineLimit()` — no line limit (unlimited lines)
 * - `lineLimit(5)` — max 5 lines
 * - `lineLimit(5, { reservesSpace: true })` — max 5 lines, reserves height even when empty (iOS 16+, tvOS 16+)
 * - `lineLimit({ min: 3, max: 8 })` — range of 3 to 8 lines (iOS 16+, tvOS 16+)
 *
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/linelimit(_:)).
 */
export function lineLimit(): ModifierConfig;
export function lineLimit(limit: number, options?: { reservesSpace?: boolean }): ModifierConfig;
export function lineLimit(range: { min: number; max: number }): ModifierConfig;
export function lineLimit(
  limitOrRange?: number | { min: number; max: number },
  options?: { reservesSpace?: boolean }
): ModifierConfig {
  if (typeof limitOrRange === 'object' && limitOrRange !== null) {
    return createModifier('lineLimit', { min: limitOrRange.min, max: limitOrRange.max });
  }
  return createModifier('lineLimit', {
    limit: limitOrRange,
    reservesSpace: options?.reservesSpace,
  });
}
/**
 * Sets the header prominence for this view.
 * @param prominence - The prominence to apply.
 */
export const headerProminence = (prominence: 'standard' | 'increased') =>
  createModifier('headerProminence', { prominence });
/**
 * Applies an inset to the rows in a list.
 * @param params - The inset to apply to the rows in a list.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/listrowinsets(_:)).
 */
export const listRowInsets = (params: {
  top?: number;
  leading?: number;
  bottom?: number;
  trailing?: number;
}) => createModifier('listRowInsets', params);
/**
 * The prominence to apply to badges associated with this environment.
 * @param badgeType - Select the type of badge
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/badgeprominence(_:)).
 */
export const badgeProminence = (badgeType: 'standard' | 'increased' | 'decreased') =>
  createModifier('badgeProminence', { badgeType });
/**
 * Generates a badge for the view from a localized string key.
 * @param value - Text view to display as a badge. Set the value to nil to hide the badge.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/badge(_:)).
 */
export const badge = (value?: string) => createModifier('badge', { value });
/**
 * Allows a view to ignore safe area constraints.
 * @platform iOS 26+
 * @param params - The margins to apply to the section in a list.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/listsectionmargins(_:_:)).
 */
export const listSectionMargins = (params?: {
  length?: number;
  edges?: 'all' | 'top' | 'bottom' | 'leading' | 'trailing' | 'horizontal' | 'vertical';
}) => createModifier('listSectionMargins', params);

/**
 * A SwiftUI text style. Mirrors SwiftUI's `Font.TextStyle`.
 */
export type FontTextStyle =
  | 'largeTitle'
  | 'title'
  | 'title2'
  | 'title3'
  | 'headline'
  | 'subheadline'
  | 'body'
  | 'callout'
  | 'footnote'
  | 'caption'
  | 'caption2';
/**
 * Sets the font properties of a view.
 *
 * Pass `textStyle` to scale with the user's Dynamic Type setting. Combine
 * it with `size` to scale a system or custom font from that size.
 *
 * @example
 * ```tsx
 * // Scales with Dynamic Type
 * <Text modifiers={[font({ textStyle: 'largeTitle', weight: 'bold' })]}>Hello</Text>
 *
 * // System font at 16 points that scales relative to the body text style
 * <Text modifiers={[font({ textStyle: 'body', size: 16 })]}>Hi</Text>
 *
 * // Custom font that scales relative to the body text style
 * <Text modifiers={[font({ textStyle: 'body', family: 'Helvetica', size: 18 })]}>Hi</Text>
 *
 * // Fixed-size system font (no Dynamic Type scaling)
 * <Text modifiers={[font({ weight: 'bold', design: 'rounded', size: 16 })]}>Static</Text>
 * ```
 * @see Official SwiftUI documentation for [`system(_:design:weight:)`](https://developer.apple.com/documentation/swiftui/font/system(_:design:weight:)), and [`custom(_:size:relativeTo:)`](https://developer.apple.com/documentation/swiftui/font/custom(_:size:relativeto:)).
 */
export const font = (params: {
  /** Custom font family name. */
  family?: string;
  /**
   * Font size in points. With `textStyle`, the size scales relative to that text style.
   *
   * @default 17
   */
  size?: number;
  /** Font weight. */
  weight?:
    | 'ultraLight'
    | 'thin'
    | 'light'
    | 'regular'
    | 'medium'
    | 'semibold'
    | 'bold'
    | 'heavy'
    | 'black';
  /** Font design. Applied when no `family` is provided. `Font.custom` always uses the embedded font's own design. */
  design?: 'default' | 'rounded' | 'serif' | 'monospaced';
  /**
   * SwiftUI text style. When set, the resulting font scales with the user's
   * Dynamic Type setting.
   */
  textStyle?: FontTextStyle;
  /**
   * Draws both lowercase and uppercase letters as small capitals.
   * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/font/smallcaps()).
   */
  smallCaps?: boolean;
  /**
   * The space between lines of text, relative to the font's standard leading.
   * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/font/leading(_:)).
   */
  leading?: 'standard' | 'tight' | 'loose';
}) => createModifier('font', params);
/**
 * A standard size for Dynamic Type, from `xSmall` through the five
 * `accessibility` sizes. Mirrors SwiftUI's `DynamicTypeSize`.
 */
export type DynamicTypeSizeValue =
  | 'xSmall'
  | 'small'
  | 'medium'
  | 'large'
  | 'xLarge'
  | 'xxLarge'
  | 'xxxLarge'
  | 'accessibility1'
  | 'accessibility2'
  | 'accessibility3'
  | 'accessibility4'
  | 'accessibility5';
/**
 * Sets or constrains the Dynamic Type size within the view, overriding the
 * value inherited from the system.
 *
 * Four variants matching SwiftUI's `dynamicTypeSize(_:)`:
 * - `dynamicTypeSize('large')` — fixes the Dynamic Type size to a single value
 * - `dynamicTypeSize({ max: 'accessibility3' })` — caps growth at a ceiling (`...accessibility3`)
 * - `dynamicTypeSize({ min: 'large' })` — sets a floor (`large...`)
 * - `dynamicTypeSize({ min: 'large', max: 'accessibility3' })` — clamps to a range (`large...accessibility3`)
 *
 * `min` and `max` are independent: pass either or both. Set it on a `<Host>` to
 * cascade the constraint to every descendant through the SwiftUI environment.
 * Keep `min` at or below `max`, or the range traps natively, like SwiftUI.
 * Per Apple's guidance, prefer capping at an accessibility size over disabling
 * Dynamic Type entirely.
 *
 * @example
 * ```tsx
 * // Cap how large text in a tight layout can grow
 * <Host modifiers={[dynamicTypeSize({ max: 'accessibility3' })]}>...</Host>
 * ```
 *
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/dynamictypesize(_:)).
 */
export function dynamicTypeSize(size: DynamicTypeSizeValue): ModifierConfig;
export function dynamicTypeSize(range: {
  min?: DynamicTypeSizeValue;
  max?: DynamicTypeSizeValue;
}): ModifierConfig;
export function dynamicTypeSize(
  sizeOrRange: DynamicTypeSizeValue | { min?: DynamicTypeSizeValue; max?: DynamicTypeSizeValue }
): ModifierConfig {
  if (typeof sizeOrRange === 'object' && sizeOrRange !== null) {
    return createModifier('dynamicTypeSize', { min: sizeOrRange.min, max: sizeOrRange.max });
  }
  return createModifier('dynamicTypeSize', { size: sizeOrRange });
}
/**
 * Asks grid layouts not to offer the view extra size in the specified axes.
 * @param axes - The dimensions in which the grid shouldn’t offer the view a share of any available space. This prevents a flexible view like a Spacer, Divider, or Color from defining the size of a row or column.
 * @returns A view that doesn’t ask an enclosing grid for extra size in one or more axes.
 */
export const gridCellUnsizedAxes = (axes?: 'horizontal' | 'vertical') =>
  createModifier('gridCellUnsizedAxes', { axes });
/**
 * Tells a view that acts as a cell in a grid to span the specified number of columns.
 * @param count - The number of columns that the view should consume when placed in a grid row.
 * @returns A view that occupies the specified number of columns in a grid row.
 */
export const gridCellColumns = (count?: number) => createModifier('gridCellColumns', { count });
/**
 * Overrides the default horizontal alignment of the grid column that the view appears in.
 * @param alignment - The HorizontalAlignment guide to use for the grid column that the view appears in.
 * @returns A view that uses the specified horizontal alignment, and that causes all cells in the same column of a grid to use the same alignment.
 * @platform iOS 16+
 */
export const gridColumnAlignment = (alignment?: 'leading' | 'center' | 'trailing') =>
  createModifier('gridColumnAlignment', { alignment });
/**
 * Specifies a custom alignment anchor for a view that acts as a grid cell.
 * @param anchor - The unit point that defines how to align the view within the bounds of its grid cell.
 * @returns A view that uses the specified anchor point to align its content.
 * @platform iOS 16+
 *
 * @example
 * ```tsx
 * // Using a preset anchor
 * <Rectangle
 *   modifiers={[
 *     gridCellAnchor({ type: 'preset', anchor: 'center' }),
 *   ]}
 * />
 *
 * // Using a custom anchor point
 * <Rectangle
 *   modifiers={[
 *     gridCellAnchor({ type: 'custom', points: { x: 0.3, y: 0.8 } }),
 *   ]}
 * />
 * ```
 */
export const gridCellAnchor = (
  anchor:
    | {
        type: 'preset';
        anchor:
          | 'zero'
          | 'leading'
          | 'center'
          | 'trailing'
          | 'topLeading'
          | 'top'
          | 'topTrailing'
          | 'bottomLeading'
          | 'bottom'
          | 'bottomTrailing';
      }
    | { type: 'custom'; points: { x: number; y: number } }
) => createModifier('gridCellAnchor', anchor);
/**
 * Specifies the label to display in the keyboard's return key. For example, `'done'`.
 * @param submitLabel - The label to display in the keyboard's return key.
 * @returns A view that uses the specified submit label.
 * @platform iOS 15+
 *
 * @example
 * ```tsx
 * <TextField
 *   modifiers={[
 *     submitLabel('search'),
 *   ]}
 * />
 * ```
 */
export const submitLabel = (
  submitLabel: 'continue' | 'done' | 'go' | 'join' | 'next' | 'return' | 'route' | 'search' | 'send'
) => createModifier('submitLabel', { submitLabel });

/**
 * Sets the keyboard type for text input views.
 * @param keyboardType - The type of keyboard to display.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/keyboardtype(_:)).
 */
export const keyboardType = (
  keyboardType:
    | 'default'
    | 'email-address'
    | 'numeric'
    | 'phone-pad'
    | 'ascii-capable'
    | 'numbers-and-punctuation'
    | 'url'
    | 'name-phone-pad'
    | 'decimal-pad'
    | 'twitter'
    | 'web-search'
    | 'ascii-capable-number-pad'
) => createModifier('keyboardType', { keyboardType });

/**
 * Disables autocorrection for text input views.
 * @param disabled - Whether autocorrection is disabled. Defaults to `true`.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/autocorrectiondisabled(_:)).
 */
export const autocorrectionDisabled = (disabled: boolean = true) =>
  createModifier('autocorrectionDisabled', { disabled });

/**
 * Adds an action to perform when the user submits a value to this view (e.g. pressing return in a text field).
 * @param handler - Function to call on submit.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/onsubmit(of:_:)).
 */
export const onSubmit = (handler: () => void) =>
  createModifierWithEventListener('onSubmit', handler);

/**
 * Sets how often the shift key in the keyboard is automatically enabled.
 * @param autocapitalization - The autocapitalization behavior.
 * @platform ios 15.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/textinputautocapitalization(_:)).
 */
export const textInputAutocapitalization = (
  autocapitalization: 'never' | 'words' | 'sentences' | 'characters'
) => createModifier('textInputAutocapitalization', { autocapitalization });

/**
 * Sets the text content type for input text, which the system uses to offer
 * suggestions (like autofill) while the user enters text.
 * @param textContentType - The semantic meaning of the text input area.
 * @platform ios 13.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/textcontenttype(_:)-ufdv).
 */
export const textContentType = (
  textContentType:
    | 'URL'
    | 'namePrefix'
    | 'name'
    | 'nameSuffix'
    | 'givenName'
    | 'middleName'
    | 'familyName'
    | 'nickname'
    | 'organizationName'
    | 'jobTitle'
    | 'location'
    | 'fullStreetAddress'
    | 'streetAddressLine1'
    | 'streetAddressLine2'
    | 'addressCity'
    | 'addressCityAndState'
    | 'addressState'
    | 'postalCode'
    | 'sublocality'
    | 'countryName'
    | 'username'
    | 'password'
    | 'newPassword'
    | 'oneTimeCode'
    | 'emailAddress'
    | 'telephoneNumber'
    | 'cellularEID'
    | 'cellularIMEI'
    | 'creditCardNumber'
    | 'creditCardExpiration'
    | 'creditCardExpirationMonth'
    | 'creditCardExpirationYear'
    | 'creditCardSecurityCode'
    | 'creditCardType'
    | 'creditCardName'
    | 'creditCardGivenName'
    | 'creditCardMiddleName'
    | 'creditCardFamilyName'
    | 'birthdate'
    | 'birthdateDay'
    | 'birthdateMonth'
    | 'birthdateYear'
    | 'dateTime'
    | 'flightNumber'
    | 'shipmentTrackingNumber'
) => createModifier('textContentType', { textContentType });

/**
 * Sets the content transition type for a view.
 * Useful for animating changes in text content, especially numeric text.
 * Use with the [`animation`](#animationanimationobject-animatedvalue) modifier to animate the transition when the content changes.
 *
 * @param transitionType - The type of content transition. The `'symbolEffect'` type applies a symbol effect transition to symbol images. Other views are unaffected by this transition. It requires iOS 17.0+, tvOS 17.0+, and macOS 14.0+. On earlier versions, the view does not change.
 * @param params - Optional parameters.
 * @param params.countsDown - Whether the numeric text counts down.
 * @param params.symbolEffect - The symbol effect to use with the `'symbolEffect'` type. Defaults to `{ effect: 'automatic' }`.
 * @param params.options - A set of options that configure how effects apply to symbol-based images. Use it with the `'symbolEffect'` type.
 *
 * @example
 * ```tsx
 * <Text modifiers={[contentTransition('numericText'), animation(Animation.default, count)]}>
 *   {count.toString()}
 * </Text>
 * ```
 *
 * @example
 * ```tsx
 * <Image
 *   systemName={isOn ? 'speaker.wave.2.fill' : 'speaker.slash.fill'}
 *   modifiers={[
 *     contentTransition('symbolEffect', { symbolEffect: { effect: 'replace', direction: 'downUp' } }),
 *     animation(Animation.default, isOn),
 *   ]}
 * />
 * ```
 *
 * @platform ios 16.0+
 * @platform tvos 16.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/contenttransition(_:)).
 */
export const contentTransition = (
  transitionType: 'numericText' | 'identity' | 'opacity' | 'interpolate' | 'symbolEffect',
  params?: {
    countsDown?: boolean;
    symbolEffect?: ContentTransitionSymbolEffect;
    options?: SymbolEffectOptions;
  }
) =>
  createModifier('contentTransition', {
    transitionType,
    countsDown: params?.countsDown,
    symbolEffect: params?.symbolEffect,
    options: flattenOptions(params?.options),
  });

export type ListStyle = 'automatic' | 'plain' | 'inset' | 'insetGrouped' | 'grouped' | 'sidebar';
/**
 * Sets the style for a List view.
 * @param style - The list style to apply.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/liststyle(_:)).
 */
export const listStyle = (style: ListStyle) => createModifier('listStyle', { style });

/**
 * Sets the label that a list's section index shows for this `Section`. People tap or drag along
 * the index to scroll the list to the section. On versions before iOS 26 it does nothing.
 * @param label - The label for the section, usually a single letter.
 * @platform ios 26.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/sectionindexlabel(_:)).
 */
export const sectionIndexLabel = (label: string) => createModifier('sectionIndexLabel', { label });

/**
 * Adds a luminance to alpha effect to this view.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/SwiftUI/View/luminanceToAlpha()).
 */
export const luminanceToAlpha = () => createModifier('luminanceToAlpha', {});

/**
 * Sets the mode by which SwiftUI resizes an image to fit its space.
 * @param capInsets - Inset values that indicate a portion of the image that SwiftUI doesn’t resize.
 * @param resizingMode - The mode by which SwiftUI resizes the image.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/image/resizable(capinsets:resizingmode:)).
 */
export const resizable = (
  capInsets?: {
    top?: number;
    bottom?: number;
    leading?: number;
    trailing?: number;
  },
  resizingMode?: 'stretch' | 'tile'
) => createModifier('resizable', { ...capInsets, resizingMode });

/**
 * Sets the mode that SwiftUI uses to render the image. In `template` mode, SwiftUI ignores the image's
 * color information and fills its opaque pixels with the foreground style, as it does for SF Symbols.
 * In `original` mode, SwiftUI keeps the image's colors. Without a mode, SwiftUI uses the image's default.
 * @param mode - The rendering mode.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/image/renderingmode(_:)).
 */
export const renderingMode = (mode?: 'template' | 'original') =>
  createModifier('renderingMode', { mode });

/**
 * Configures the view's title for purposes of navigation, using a string.
 * @param title - The title to display.
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/navigationtitle(_:)).
 */
export const navigationTitle = (title: string) => createModifier('navigationTitle', { title });

/**
 * Title display modes for the `navigationBarTitleDisplayMode` modifier.
 * @platform ios
 */
export type NavigationBarTitleDisplayMode = 'automatic' | 'inline' | 'large';

/**
 * Configures the title display mode for a navigation bar.
 * @param displayMode - The style to use for displaying the navigation bar title.
 * @platform ios
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/navigationbartitledisplaymode(_:)).
 */
export const navigationBarTitleDisplayMode = (displayMode: NavigationBarTitleDisplayMode) =>
  createModifier('navigationBarTitleDisplayMode', { displayMode });

/**
 * Title display modes for the `toolbarTitleDisplayMode` modifier. On tvOS, `large` and
 * `inlineLarge` have no effect. On macOS, `large` has no effect.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @platform macos 14.0+
 */
export type ToolbarTitleDisplayMode = 'automatic' | 'inline' | 'inlineLarge' | 'large';

/**
 * Configures the title display mode for a toolbar.
 * @param mode - The style to use for displaying the toolbar title.
 * @platform ios 17.0+
 * @platform tvos 17.0+
 * @platform macos 14.0+
 * @see Official [SwiftUI documentation](https://developer.apple.com/documentation/swiftui/view/toolbartitledisplaymode(_:)).
 */
export const toolbarTitleDisplayMode = (mode: ToolbarTitleDisplayMode) =>
  createModifier('toolbarTitleDisplayMode', { mode });

// =============================================================================
// Type Definitions
// =============================================================================

/**
 * Union type of all built-in modifier return types.
 * This provides type safety for the modifiers array.
 * @hidden
 */
export type BuiltInModifier =
  | ReturnType<typeof listSectionSpacing>
  | ReturnType<typeof background>
  | ReturnType<typeof cornerRadius>
  | ReturnType<typeof shadow>
  | ReturnType<typeof frame>
  | ReturnType<typeof padding>
  | ReturnType<typeof fixedSize>
  | ReturnType<typeof ignoreSafeArea>
  | ReturnType<typeof onTapGesture>
  | ReturnType<typeof onLongPressGesture>
  | ReturnType<typeof onAppear>
  | ReturnType<typeof luminanceToAlpha>
  | ReturnType<typeof onDisappear>
  | ReturnType<typeof onGeometryChange>
  | ReturnType<typeof opacity>
  | ReturnType<typeof clipShape>
  | ReturnType<typeof border>
  | ReturnType<typeof strokeBorder>
  | ReturnType<typeof scaleEffect>
  | ReturnType<typeof rotationEffect>
  | ReturnType<typeof rotation3DEffect>
  | ReturnType<typeof offset>
  | ReturnType<typeof foregroundColor>
  | ReturnType<typeof foregroundStyle>
  | ReturnType<typeof bold>
  | ReturnType<typeof italic>
  | ReturnType<typeof monospacedDigit>
  | ReturnType<typeof tint>
  | ReturnType<typeof hidden>
  | ReturnType<typeof disabled>
  | ReturnType<typeof redacted>
  | ReturnType<typeof unredacted>
  | ReturnType<typeof privacySensitive>
  | ReturnType<typeof invalidatableContent>
  | ReturnType<typeof zIndex>
  | ReturnType<typeof blur>
  | ReturnType<typeof brightness>
  | ReturnType<typeof contrast>
  | ReturnType<typeof saturation>
  | ReturnType<typeof hueRotation>
  | ReturnType<typeof colorInvert>
  | ReturnType<typeof grayscale>
  | ReturnType<typeof buttonStyle>
  | ReturnType<typeof buttonBorderShape>
  | ReturnType<typeof toggleStyle>
  | ReturnType<typeof menuStyle>
  | ReturnType<typeof menuIndicator>
  | ReturnType<typeof controlSize>
  | ReturnType<typeof imageScale>
  | ReturnType<typeof labelStyle>
  | ReturnType<typeof labelsHidden>
  | ReturnType<typeof textFieldStyle>
  | ReturnType<typeof menuActionDismissBehavior>
  | ReturnType<typeof accessibilityLabel>
  | ReturnType<typeof accessibilityHint>
  | ReturnType<typeof accessibilityValue>
  | ReturnType<typeof accessibilityInputLabels>
  | ReturnType<typeof accessibilityIdentifier>
  | ReturnType<typeof accessibilityHidden>
  | ReturnType<typeof accessibilityElement>
  | ReturnType<typeof accessibilityAddTraits>
  | ReturnType<typeof accessibilityRemoveTraits>
  | ReturnType<typeof layoutPriority>
  | ReturnType<typeof mask>
  | ReturnType<typeof overlay>
  | ReturnType<typeof backgroundOverlay>
  | ReturnType<typeof aspectRatio>
  | ReturnType<typeof clipped>
  | ReturnType<typeof glassEffect>
  | ReturnType<typeof glassEffectId>
  | ReturnType<typeof geometryGroup>
  | ReturnType<typeof animation>
  | ReturnType<typeof containerShape>
  | ReturnType<typeof contentShape>
  | ReturnType<typeof containerRelativeFrame>
  | ReturnType<typeof scrollContentBackground>
  | ReturnType<typeof scrollDisabled>
  | ReturnType<typeof preferredColorScheme>
  | ReturnType<typeof scrollClipDisabled>
  | ReturnType<typeof scrollIndicators>
  | ReturnType<typeof scrollEdgeEffectStyle>
  | ReturnType<typeof defaultScrollAnchor>
  | ReturnType<typeof defaultScrollAnchorForRole>
  | ReturnType<typeof scrollTargetBehavior>
  | ReturnType<typeof scrollTargetLayout>
  | ReturnType<typeof id>
  | ReturnType<typeof scrollPosition>
  | ReturnType<typeof onScrollPhaseChange>
  | NonNullable<ReturnType<typeof useScrollGeometryChange>>
  | ReturnType<typeof onHingeChange>
  | ReturnType<typeof moveDisabled>
  | ReturnType<typeof deleteDisabled>
  | ReturnType<typeof environment>
  | ReturnType<typeof listRowBackground>
  | ReturnType<typeof listRowSeparator>
  | ReturnType<typeof listRowSeparatorTint>
  | ReturnType<typeof listRowSpacing>
  | ReturnType<typeof alignmentGuide>
  | ReturnType<typeof truncationMode>
  | ReturnType<typeof allowsTightening>
  | ReturnType<typeof kerning>
  | ReturnType<typeof textCase>
  | ReturnType<typeof underline>
  | ReturnType<typeof strikethrough>
  | ReturnType<typeof multilineTextAlignment>
  | ReturnType<typeof textSelection>
  | ReturnType<typeof lineSpacing>
  | ReturnType<typeof lineHeight>
  | ReturnType<typeof lineLimit>
  | ReturnType<typeof headerProminence>
  | ReturnType<typeof listRowInsets>
  | ReturnType<typeof badgeProminence>
  | ReturnType<typeof badge>
  | ReturnType<typeof listSectionMargins>
  | ReturnType<typeof font>
  | ReturnType<typeof dynamicTypeSize>
  | ReturnType<typeof gridCellUnsizedAxes>
  | ReturnType<typeof gridCellColumns>
  | ReturnType<typeof gridColumnAlignment>
  | ReturnType<typeof gridCellAnchor>
  | ReturnType<typeof submitLabel>
  | ReturnType<typeof keyboardType>
  | ReturnType<typeof autocorrectionDisabled>
  | ReturnType<typeof onSubmit>
  | ReturnType<typeof textInputAutocapitalization>
  | ReturnType<typeof textContentType>
  | ReturnType<typeof datePickerStyle>
  | ReturnType<typeof progressViewStyle>
  | ReturnType<typeof gaugeStyle>
  | ReturnType<typeof listStyle>
  | ReturnType<typeof contentTransition>
  | ReturnType<typeof resizable>
  | ReturnType<typeof renderingMode>
  | ReturnType<typeof symbolEffect>
  | ReturnType<typeof widgetAccentedRenderingMode>
  | ReturnType<typeof widgetURL>
  | ReturnType<typeof activityBackgroundTint>
  | ReturnType<typeof containerBackground>
  | ReturnType<typeof navigationTitle>
  | ReturnType<typeof navigationBarTitleDisplayMode>
  | ReturnType<typeof toolbarTitleDisplayMode>;

/**
 * Main ViewModifier type that supports both built-in and 3rd party modifiers.
 * 3rd party modifiers should return ModifierConfig objects with their own type strings.
 * @hidden
 */
export type ViewModifier = BuiltInModifier | ModifierConfig;

// =============================================================================
// Utility Functions
// =============================================================================

export * from './createModifier';
export * from './utils';

/**
 * Type guard to check if a value is a valid modifier.
 * @hidden
 */
export const isModifier = (value: any): value is ModifierConfig => {
  return typeof value === 'object' && value !== null && typeof value.$type === 'string';
};

/**
 * Filters an array to only include valid modifiers.
 * @hidden
 */
export const filterModifiers = (modifiers: unknown[]): ModifierConfig[] => {
  return modifiers.filter(isModifier);
};

export * from './animation/index';
export * from './containerBackground';
export * from './containerShape';
export * from './contentShape';
export * from './shapes/index';
export * from './background';
export type * from './types';
export * from './tag';
export * from './pickerStyle';
export * from './menuOrder';
export * from './tabViewModifiers';
export * from './navigationModifiers';
export * from './arrangementModifiers';
export * from './datePickerStyle';
export * from './progressViewStyle';
export * from './gaugeStyle';
export * from './presentationModifiers';
export * from './environment';
export type { ShapeStyle } from './shapeStyle';
export * from './scrollPosition';
export * from './searchable';
export * from './symbolEffect';
export * from './scrollObservation';
export * from './hingeObservation';
export * from './widgets';
export type {
  TimingAnimationParams,
  SpringAnimationParams,
  InterpolatingSpringAnimationParams,
  SpringPresetAnimationParams,
  ChainableAnimationType,
} from './animation/types';
