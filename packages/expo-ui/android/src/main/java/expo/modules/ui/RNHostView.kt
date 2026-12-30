package expo.modules.ui

import android.annotation.SuppressLint
import android.content.Context
import android.text.Spanned
import android.text.style.ClickableSpan
import android.util.Log
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewParent
import android.widget.FrameLayout
import androidx.annotation.UiThread
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.AbstractComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.NestedScrollingChild
import androidx.core.view.NestedScrollingChild3
import androidx.core.view.NestedScrollingChildHelper
import androidx.core.view.ViewCompat
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.config.ReactFeatureFlags
import com.facebook.react.uimanager.JSPointerDispatcher
import com.facebook.react.uimanager.JSTouchDispatcher
import com.facebook.react.uimanager.ReactCompoundView
import com.facebook.react.uimanager.ReactCompoundViewGroup
import com.facebook.react.uimanager.RootView
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.TouchTargetHelper
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.EventDispatcher
import com.facebook.react.views.image.ReactImageView
import com.facebook.react.views.text.ReactTextView
import com.facebook.react.views.view.ReactViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ComposableScope
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.ExpoComposeView
import expo.modules.kotlin.views.OptimizedComposeProps
import java.util.WeakHashMap

@OptimizedComposeProps
internal data class RNHostViewProps(
  val matchContentsHorizontal: MutableState<Boolean?> = mutableStateOf(null),
  val matchContentsVertical: MutableState<Boolean?> = mutableStateOf(null),
  //  Adds LeafNode and MeasurableYogaNode trait in Shadow node
  val expoInternalSizeFromChildren: MutableState<Boolean?> = mutableStateOf(null),
  val modifiers: MutableState<ModifierList> = mutableStateOf(emptyList())
) : ComposeProps

@SuppressLint("ViewConstructor")
internal class RNHostView(context: Context, appContext: AppContext) :
  ExpoComposeView<RNHostViewProps>(context, appContext) {
  companion object {
    private const val TAG = "RNHostView"
  }

  override val props = RNHostViewProps()

  private val childViewState = mutableStateOf<View?>(null)
  private val wrapperState = mutableStateOf<TouchDispatchingRootViewGroup?>(null)

  internal val hostedChild: View?
    get() = childViewState.value

  /**
   * Whether this view owns its subtree's touches. False everywhere except content presented in its
   * own window, where no React root sits above us to dispatch.
   *
   * Snapshot state because `publishContentOriginModifier` reads it during composition, and the prop
   * can arrive after the first composition. A plain field would leave that composition publishing an
   * origin from a coordinate space this view no longer measures from.
   */
  private val layoutRootState = mutableStateOf(false)
  private val layoutRoot: Boolean
    get() = layoutRootState.value

  private var lastContentOriginX = Double.NaN
  private var lastContentOriginY = Double.NaN

  internal fun setLayoutRoot(value: Boolean) {
    val changed = layoutRootState.value != value
    layoutRootState.value = value
    wrapperState.value?.dispatchesTouchesToJS = value
    if (changed && value) {
      // As a layout root this view stops publishing an origin, so drop the one it already published.
      clearPublishedContentOrigin()
    }
  }

  private val childSizeState = mutableStateOf(IntSize.Zero)
  private val childLayoutListener = View.OnLayoutChangeListener { _, l, t, r, b, _, _, _, _ ->
    childSizeState.value = IntSize(r - l, b - t)
  }

  override fun addView(child: View, index: Int, params: ViewGroup.LayoutParams) {
    childViewState.value = child
    childSizeState.value = if (child.width > 0 && child.height > 0) {
      IntSize(child.width, child.height)
    } else {
      IntSize.Zero
    }
    child.addOnLayoutChangeListener(childLayoutListener)
    val wrapper = TouchDispatchingRootViewGroup(child.context).apply {
      dispatchesTouchesToJS = layoutRoot
      val reactContext = child.context as? ReactContext
      if (reactContext != null) {
        eventDispatcher = UIManagerHelper.getEventDispatcherForReactTag(reactContext, child.id)
      } else {
        Log.e(TAG, "RNHostView: child context is not a ReactContext, touch events will not be dispatched to JS")
      }
      addView(child, FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }
    wrapperState.value = wrapper
  }

  override fun removeView(view: View) {
    if (view == childViewState.value) {
      view.removeOnLayoutChangeListener(childLayoutListener)
      wrapperState.value?.removeView(view)
      clearPublishedContentOrigin()
      childViewState.value = null
      wrapperState.value = null
    } else {
      super.removeView(view)
    }
  }

  override fun removeViewAt(index: Int) {
    childViewState.value?.let { child ->
      child.removeOnLayoutChangeListener(childLayoutListener)
      wrapperState.value?.removeView(child)
    }
    clearPublishedContentOrigin()
    childViewState.value = null
    wrapperState.value = null
  }

  /**
   * The removal paths above do not run when React unmounts this view with its child still attached,
   * so the module also calls this when the view is destroyed in OnViewDestroys. Without it the entry would stay in the
   * process-global registry
   */
  internal fun clearPublishedContentOrigin() {
    lastContentOriginX = Double.NaN
    lastContentOriginY = Double.NaN
    shadowNodeProxy.clearContentOrigin()
  }

  // Compose places the views between this view and its `Host`, so `measure()` must skip their Yoga
  // origins. A zero content origin on each one does that while this view is attached.
  private var composeAncestors: List<ExpoComposeView<*>> = emptyList()

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    composeAncestors = generateSequence(parent) { it.parent }
      .takeWhile { it is ExpoComposeView<*> && !it.shouldUseAndroidLayout }
      .filterIsInstance<ExpoComposeView<*>>()
      .toList()
    composeAncestors.forEach(ZeroContentOrigins::acquire)
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    composeAncestors.forEach(ZeroContentOrigins::release)
    composeAncestors = emptyList()
  }

  @Composable
  override fun ComposableScope.Content() {
    val matchContentsHorizontal = props.matchContentsHorizontal.value ?: false
    val matchContentsVertical = props.matchContentsVertical.value ?: false
    val scope: ComposableScope = this

    wrapperState.value?.let { wrapper ->
      childViewState.value ?: return@let
      val sizingModifier = when {
        matchContentsHorizontal && matchContentsVertical -> applySizeFromYogaNodeModifier()
        matchContentsVertical ->
          Modifier
            .fillMaxWidth()
            .then(reportSizeToYogaNodeModifier(reportHeight = false))
            .then(applyHeightFromYogaNodeModifier())
        matchContentsHorizontal ->
          Modifier
            .fillMaxHeight()
            .then(reportSizeToYogaNodeModifier(reportWidth = false))
            .then(applyWidthFromYogaNodeModifier())
        else ->
          Modifier
            .fillMaxSize()
            .then(reportSizeToYogaNodeModifier())
      }
      // A chain applies outside-in. Caller modifiers go first so a `padding` or `border` shrinks the
      // box before its size is reported and its origin is read.
      val modifiers = ModifierRegistry.applyModifiers(props.modifiers.value, appContext, scope, globalEventDispatcher)
        .then(sizingModifier)
        .then(publishContentOriginModifier())
        .then(reportComposeClaimModifier(wrapper))

      // `addView` creates a new wrapper for each mounted child, and `AndroidView` only calls `factory` once.
      key(wrapper) {
        AndroidView(
          factory = {
            detachForReuse(wrapper)
            wrapper
          },
          modifier = modifiers
        )
      }
    }
  }

  // Sets Compose view size from Yoga node size, tracked by the view-owned layout listener above.
  @Composable
  private fun applySizeFromYogaNodeModifier(): Modifier {
    val density = LocalDensity.current
    val childSize = childSizeState.value

    return with(density) {
      if (childSize.width > 0 && childSize.height > 0) {
        // When RNHostView's size is greater than its parent, then parent centers RNHostView and truncates its top and bottom.
        // e.g. Parent size = 200px, RNHostView size = 300px, the parent will position the RNHostView at center and truncate 50px from top and bottom.
        // This causes issues where the top of RNHostView can go out of screen.
        // These scenario mostly happen when a Keyboard opens in a sheet.
        // https://github.com/expo/expo/issues/49399
        // Adding wrapContentSize with Alignment.TopCenter and unbounded = true
        // makes sure that the RNHostView is always positioned at the top of its parent.
        // Only the vertical axis changes. A matchContents child is measured unconstrained, so it is
        // routinely wider than its Compose slot, and centering it horizontally is what keeps its
        // contents lined up with the parent.
        Modifier
          .wrapContentSize(Alignment.TopCenter, unbounded = true)
          .requiredSize(
            childSize.width.toDp(),
            childSize.height.toDp()
          )
      } else {
        Modifier
      }
    }
  }

  @Composable
  private fun applyHeightFromYogaNodeModifier(): Modifier {
    val height = childSizeState.value.height
    if (height <= 0) {
      return Modifier
    }
    return Modifier
      .wrapContentHeight(Alignment.Top, unbounded = true)
      .requiredHeight(with(LocalDensity.current) { height.toDp() })
  }

  @Composable
  private fun applyWidthFromYogaNodeModifier(): Modifier {
    val width = childSizeState.value.width
    if (width <= 0) {
      return Modifier
    }
    return Modifier
      .wrapContentWidth(Alignment.CenterHorizontally, unbounded = true)
      .requiredWidth(with(LocalDensity.current) { width.toDp() })
  }

  /**
   * Publishes where Compose placed this view inside its `Host`, which Yoga has no way to know:
   * Yoga puts the box at the `Host`'s origin while Compose may draw it anywhere inside. Without
   * this, `measure()` reports the Yoga box, this makes Pressable cancel its press when the finger moves.
   */
  @Composable
  private fun publishContentOriginModifier(): Modifier {
    // When layoutRoot is true, we don't set content origin because view acts like root and measure uses the view's origin as the origin.
    if (layoutRoot) {
      return Modifier
    }
    val density = LocalDensity.current
    return Modifier.onGloballyPositioned { coordinates ->
      val position = coordinates.positionInRoot()
      with(density) {
        val x = position.x.toDp().value.toDouble()
        val y = position.y.toDp().value.toDouble()
        if (x != lastContentOriginX || y != lastContentOriginY) {
          lastContentOriginX = x
          lastContentOriginY = y
          shadowNodeProxy.setContentOrigin(x, y)
        }
      }
    }
  }

  // After every handler has run, a consumed change means Compose claimed the gesture.
  private fun reportComposeClaimModifier(wrapper: TouchDispatchingRootViewGroup): Modifier =
    Modifier.pointerInput(wrapper) {
      awaitPointerEventScope {
        while (true) {
          val event = awaitPointerEvent(PointerEventPass.Final)
          if (event.changes.any { it.isConsumed }) {
            wrapper.onComposeClaimedGesture()
          }
          // Also covers gestures whose down never reached the wrapper.
          if (event.changes.all { !it.pressed }) {
            wrapper.clearGestureLeftToCompose()
          }
        }
      }
    }

  // Sets Yoga node size from Compose view size
  // Listens to Compose view size changes and updates the Yoga node size
  @Composable
  private fun reportSizeToYogaNodeModifier(reportWidth: Boolean = true, reportHeight: Boolean = true): Modifier {
    val density = LocalDensity.current
    return Modifier.onSizeChanged { size ->
      with(density) {
        shadowNodeProxy.setViewSize(
          if (reportWidth) {
            size.width.toDp().value.toDouble()
          } else {
            Double.NaN
          },
          if (reportHeight) {
            size.height.toDp().value.toDouble()
          } else {
            Double.NaN
          }
        )
      }
    }
  }
}

/**
 * Counts, for each Compose ancestor, the attached `RNHostView`s below it. Several can share an
 * ancestor, so the ancestor's zero content origin is set when its count becomes 1 and cleared when
 * it returns to 0.
 */
internal object ZeroContentOrigins {
  private val counts = WeakHashMap<ExpoComposeView<*>, Int>()

  @UiThread
  fun acquire(view: ExpoComposeView<*>) {
    val count = counts[view] ?: 0
    if (count == 0) {
      view.shadowNodeProxy.setContentOrigin(0.0, 0.0)
    }
    counts[view] = count + 1
  }

  @UiThread
  fun release(view: ExpoComposeView<*>) {
    val count = counts[view] ?: return
    if (count > 1) {
      counts[view] = count - 1
      return
    }
    counts.remove(view)
    view.shadowNodeProxy.clearContentOrigin()
  }

  /**
   * Called on reload, after the content origins themselves are cleared. A late `release` from the
   * old app context then finds no count and can't clear an entry for a reused tag.
   */
  @UiThread
  fun clear() {
    counts.clear()
  }
}

/**
 * Removes [wrapper] from the view that currently contains it, and clears its bounds.
 *
 * `AndroidView` hands back this same wrapper every time Compose rebuilds it, but Compose puts it
 * inside a brand new container each time, so it has to leave the old one first. A removed view keeps
 * the bounds that container gave it, and React Native finds touch targets by bounds — so until
 * Compose lays the wrapper out again it would claim a screen area it no longer occupies and swallow
 * presses meant for whatever is really there. Clearing the bounds keeps it out of the way.
 * This causes https://github.com/expo/expo/issues/46386
 */
internal fun detachForReuse(wrapper: View) {
  (wrapper.parent as? ViewGroup)?.removeView(wrapper)
  wrapper.layout(0, 0, 0, 0)
}

/**
 * React Native looks for touch targets from the last child to the first, and Compose appends helper
 * views such as ripple containers to its owner view after the hosted views. Those helpers have no
 * React tag, so a touch on them goes to the `Host` instead of the hosted view.
 * This is a workaround: React Native has no way to let the `Host` choose the touch target.
 * This causes https://github.com/expo/expo/issues/51159
 */
internal fun keepLastForTouchTargeting(composeOwnerView: ViewGroup, hostedViewsContainer: View) {
  if (composeOwnerView.indexOfChild(hostedViewsContainer) != composeOwnerView.childCount - 1) {
    composeOwnerView.bringChildToFront(hostedViewsContainer)
  }
  composeOwnerView.setOnHierarchyChangeListener(object : ViewGroup.OnHierarchyChangeListener {
    override fun onChildViewAdded(parent: View, child: View) {
      if (child !== hostedViewsContainer) {
        composeOwnerView.bringChildToFront(hostedViewsContainer)
      }
    }

    override fun onChildViewRemoved(parent: View, child: View) = Unit
  })
}

/**
 * A thin FrameLayout that intercepts touch events and dispatches them to JS via
 * JSTouchDispatcher/JSPointerDispatcher, replicating the pattern from React Native's
 * DialogRootViewGroup in ReactModalHostView.
 * Implements NestedScrollingChild3 to forward scroll events up to the parent Compose view, because Compose only listens for NestedScrollingChild3 nested-scroll events.
 */
private class TouchDispatchingRootViewGroup(
  context: Context
) : FrameLayout(context), RootView, NestedScrollingChild3 {
  private val jsTouchDispatcher = JSTouchDispatcher(this)
  private var jsPointerDispatcher: JSPointerDispatcher? = null

  // The "child face": this helper does the real work of finding the nearest scrolling-aware
  // ancestor (Compose, here) and forwarding our scroll offers to it.
  private val childHelper = NestedScrollingChildHelper(this)

  // How far the sheet has slid this view on-screen since the gesture began. Used to keep the
  // FlatList's touch coordinates coherent while the view moves under the finger.
  private val gestureStartLocation = IntArray(2)
  private val currentLocation = IntArray(2)
  private var trackingGestureOffset = false

  // True if the sheet consumed scroll on the most recent drag frame; drives the settle decision.
  private var sheetMovingOnLastDragFrame = false

  // True once a descendant asked us to stop ancestors from intercepting this gesture, so a later
  // release from a different descendant doesn't reach Compose. See requestDisallowInterceptTouchEvent.
  private var forwardedDisallowIntercept = false

  // True once a fling was dispatched this gesture, so the gentle-release settle doesn't double-fire.
  private var flingHandledThisGesture = false

  var eventDispatcher: EventDispatcher? = null

  /**
   * Whether this view streams its subtree's touches to JavaScript.
   *
   * When false, an ancestor React root is already streaming them, and dispatching a second time
   * would produce two streams in two coordinate spaces — the ancestor's moves land outside the
   * host-relative responder region and `Pressable` drops the press on the first movement. The
   * nested-scroll cooperation below stays active either way; only the JavaScript dispatch and the
   * ancestor suppression are conditional.
   */
  var dispatchesTouchesToJS: Boolean = false

  // The down of a gesture this view left to Compose, until Compose claims it or the next gesture.
  private var gestureLeftToCompose: MotionEvent? = null

  private val reactContext: ThemedReactContext
    get() = context as ThemedReactContext

  init {
    if (ReactFeatureFlags.dispatchPointerEvents) {
      jsPointerDispatcher = JSPointerDispatcher(this)
    }
    childHelper.isNestedScrollingEnabled = true
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    // Always gets called with EXACTLY mode
    // because parent has fillMaxSize (matchContents = false), requiredSize (matchContents = true), or a
    // fillMax* + required* pair (one matched axis) modifiers
    setMeasuredDimension(
      MeasureSpec.getSize(widthMeasureSpec),
      MeasureSpec.getSize(heightMeasureSpec)
    )
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    // No-op: don't re-layout children. Yoga calls child.layout() directly
    // and we must not override those values.
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    // Walk up until the parent is the ComposeView. That ancestor is the Compose owner view, and the
    // child we came from is the container that Compose keeps all hosted views in.
    var hostedViewsContainer: View = this
    var composeOwnerView = parent as? ViewGroup
    while (composeOwnerView != null && composeOwnerView.parent !is AbstractComposeView) {
      hostedViewsContainer = composeOwnerView
      composeOwnerView = composeOwnerView.parent as? ViewGroup
    }
    composeOwnerView?.let { keepLastForTouchTargeting(it, hostedViewsContainer) }
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    clearGestureLeftToCompose()
  }

  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
      // This view handles the JS side of its gestures, so the `Host` must not cancel them.
      findAncestorHostView()?.reactNativeContentHit = true
      // Like a native view that doesn't handle touches, plain hosted content lets the Compose
      // parent handle the gesture. Only a host that dispatches to JavaScript must own its gestures.
      clearGestureLeftToCompose()
      if (!dispatchesTouchesToJS && !hasNativeTouchTarget(ev.x, ev.y)) {
        gestureLeftToCompose = MotionEvent.obtain(ev)
        return false
      }
    }
    if (
      ev.actionMasked == MotionEvent.ACTION_CANCEL &&
      !dispatchesTouchesToJS &&
      !isCancelFromReactNative()
    ) {
      // Compose cancels this subtree when a gesture detector above it claims the gesture. The
      // ancestor root, which dispatches this subtree's touches, keeps streaming moves, so a
      // `Pressable` still fires on release. Tell it a native child took over.
      //
      // No child: the gesture is gone from here, so no end call follows, and naming one would leave
      // the root's pointer dispatcher armed for good. Its pointer stream stays live as a result.
      notifyAncestorRootViews { it.onChildStartedNativeGesture(null, ev) }
    }
    if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
      // Ancestor React roots (the surface root, outer hosts) also see this gesture and dispatch a
      // duplicate JS touch stream in their own coordinate space. Their moves land outside the
      // host-relative responder region and break `Pressable`. Tell them a native child owns the
      // gesture, before dispatching our own start, so their stream ends ahead of it.
      //
      // Only when we are the one dispatching. Otherwise their stream is the only one there is, and
      // suppressing it would leave this subtree with no touches at all.
      if (dispatchesTouchesToJS) {
        notifyAncestorRootViews { it.onChildStartedNativeGesture(this, ev) }
      }
      // dispatchTouchEvent is the true start of every gesture, so reset all per-gesture state here.
      getLocationInWindow(gestureStartLocation)
      trackingGestureOffset = true
      sheetMovingOnLastDragFrame = false
      flingHandledThisGesture = false
      forwardedDisallowIntercept = false
    }

    // While a nested scroll is in flight the sheet may be sliding this whole view up/down. Re-express
    // every event as if the view hadn't moved, so the FlatList's own scroll tracking stays coherent.
    val handled = if (trackingGestureOffset && hasNestedScrollingParent()) {
      getLocationInWindow(currentLocation)
      val dy = currentLocation[1] - gestureStartLocation[1]
      if (dy != 0) {
        ev.offsetLocation(0f, dy.toFloat())
        val result = super.dispatchTouchEvent(ev)
        ev.offsetLocation(0f, -dy.toFloat())
        result
      } else {
        super.dispatchTouchEvent(ev)
      }
    } else {
      super.dispatchTouchEvent(ev)
    }

    if (ev.actionMasked == MotionEvent.ACTION_UP || ev.actionMasked == MotionEvent.ACTION_CANCEL) {
      trackingGestureOffset = false
      if (dispatchesTouchesToJS) {
        notifyAncestorRootViews { it.onChildEndedNativeGesture(this, ev) }
      }
    }
    return handled
  }

  /**
   * Whether this cancel reached the `Host` from React Native rather than from Compose. The JS
   * responder's view intercepts the stream once it's granted, which cancels its native children,
   * including the `Host` of a `MaskedView` laid over a `Pressable`. JS still owns that gesture, so
   * reporting it as a native one would cancel the press it belongs to.
   */
  private fun isCancelFromReactNative(): Boolean {
    return findAncestorHostView()?.isDispatchingCancelFromParent ?: false
  }

  /**
   * Whether a view under the point handles touches natively, like a scroll view, a text input, a
   * switch, or a nested `Host`. Plain views, text and images only reach JavaScript through the
   * ancestor root, so they don't count.
   */
  private fun hasNativeTouchTarget(x: Float, y: Float): Boolean {
    // React Native's own hit test, so `hitSlop`, transforms, `zIndex`, `pointerEvents` and children
    // drawn outside their parent pick the same target that JavaScript gets.
    // `targetPoint` ends up relative to the deepest view under the point.
    val targetPoint = FloatArray(2)
    val path = TouchTargetHelper.findTargetPathAndCoordinatesForTouch(x, y, this, targetPoint)
    val targetView = path.firstNotNullOfOrNull { it.getView() }
    return path.any { target ->
      val view = target.getView()
      val localPoint = targetPoint.takeIf { view === targetView }
      view != null && view !== this && handlesTouchesNatively(view, localPoint)
    }
  }

  private fun handlesTouchesNatively(view: View, localPoint: FloatArray?): Boolean {
    return when {
      // React Native makes a `Pressable` clickable. `accessible` alone only makes a view focusable.
      view is ReactViewGroup || view is ReactImageView -> view.isClickable || view.isLongClickable
      // A `Text` with `onPress` is focusable on Android, and a nested one is a link span.
      view is ReactTextView ->
        view.isClickable ||
          view.isLongClickable ||
          view.isFocusable ||
          hasLinkSpanAt(view, localPoint)
      // `PreparedLayoutTextView` is internal, so it's matched as React Native's other text view type.
      view is ReactCompoundView && view !is ReactCompoundViewGroup ->
        view.isClickable || view.isLongClickable || view.isFocusable
      // A nested `Host` can hold Compose controls.
      view is ExpoComposeView<*> -> true
      // Other native views: controls, text inputs and scroll views handle touches. Views that only
      // draw, like an image or a gradient, don't.
      else ->
        view.isClickable ||
          view.isLongClickable ||
          view.isFocusable ||
          view.isScrollContainer ||
          view is NestedScrollingChild ||
          view.canScrollVertically(1) || view.canScrollVertically(-1) ||
          view.canScrollHorizontally(1) || view.canScrollHorizontally(-1)
    }
  }

  // Only a link under the point counts, so the rest of the text still lets the parent handle it.
  private fun hasLinkSpanAt(view: ReactTextView, localPoint: FloatArray?): Boolean {
    if (localPoint == null) {
      return false
    }
    val text = view.text as? Spanned ?: return false
    val layout = view.layout ?: return false
    val lineX = localPoint[0] - view.totalPaddingLeft + view.scrollX
    val lineY = (localPoint[1] - view.totalPaddingTop + view.scrollY).toInt()
    if (lineY < 0 || lineY > layout.height) {
      return false
    }
    val line = layout.getLineForVertical(lineY)
    if (lineX < layout.getLineLeft(line) || lineX > layout.getLineRight(line)) {
      return false
    }
    val offset = layout.getOffsetForHorizontal(line, lineX)
    return text.getSpans(offset, offset, ClickableSpan::class.java).isNotEmpty()
  }

  /**
   * A gesture this view left to Compose reaches JavaScript through the ancestor root. When Compose
   * takes it, for example a `clickable` press or a `LazyColumn` scroll, tell the root, so JavaScript
   * cancels its touch the same way it does for a native child that claims a gesture.
   */
  fun onComposeClaimedGesture() {
    val down = gestureLeftToCompose ?: return
    gestureLeftToCompose = null
    notifyAncestorRootViews { it.onChildStartedNativeGesture(null, down) }
    down.recycle()
  }

  fun clearGestureLeftToCompose() {
    gestureLeftToCompose?.recycle()
    gestureLeftToCompose = null
  }

  private fun findAncestorHostView(): HostView? {
    var current: ViewParent? = parent
    while (current != null) {
      if (current is HostView) {
        return current
      }
      current = current.parent
    }
    return null
  }

  private inline fun notifyAncestorRootViews(block: (RootView) -> Unit) {
    var current: ViewParent? = parent
    while (current != null) {
      (current as? RootView)?.let(block)
      current = current.parent
    }
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (dispatchesTouchesToJS) {
      eventDispatcher?.let { dispatcher ->
        jsTouchDispatcher.handleTouchEvent(event, dispatcher, reactContext)
        jsPointerDispatcher?.handleMotionEvent(event, dispatcher, true)
      }
    }
    return super.onInterceptTouchEvent(event)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (dispatchesTouchesToJS) {
      eventDispatcher?.let { dispatcher ->
        jsTouchDispatcher.handleTouchEvent(event, dispatcher, reactContext)
        jsPointerDispatcher?.handleMotionEvent(event, dispatcher, false)
      }
    }
    super.onTouchEvent(event)
    return true
  }

  override fun onInterceptHoverEvent(event: MotionEvent): Boolean {
    if (dispatchesTouchesToJS) {
      eventDispatcher?.let { jsPointerDispatcher?.handleMotionEvent(event, it, true) }
    }
    return super.onInterceptHoverEvent(event)
  }

  override fun onHoverEvent(event: MotionEvent): Boolean {
    if (dispatchesTouchesToJS) {
      eventDispatcher?.let { jsPointerDispatcher?.handleMotionEvent(event, it, false) }
    }
    return super.onHoverEvent(event)
  }

  @OptIn(UnstableReactNativeAPI::class)
  override fun onChildStartedNativeGesture(childView: View?, ev: MotionEvent) {
    if (!dispatchesTouchesToJS) {
      // React Native notifies only the first RootView above the child, which is us. Relay it to the
      // root that actually dispatches, or a Pressable inside a hosted scrollable fires after a scroll.
      notifyAncestorRootViews { it.onChildStartedNativeGesture(childView, ev) }
      return
    }
    eventDispatcher?.let { dispatcher ->
      jsTouchDispatcher.onChildStartedNativeGesture(ev, dispatcher, reactContext)
      jsPointerDispatcher?.onChildStartedNativeGesture(childView, ev, dispatcher)
    }
  }

  override fun onChildEndedNativeGesture(childView: View, ev: MotionEvent) {
    if (!dispatchesTouchesToJS) {
      notifyAncestorRootViews { it.onChildEndedNativeGesture(childView, ev) }
      return
    }
    eventDispatcher?.let { jsTouchDispatcher.onChildEndedNativeGesture(ev, it) }
    jsPointerDispatcher?.onChildEndedNativeGesture()
  }

  override fun handleException(t: Throwable) {
    reactContext.reactApplicationContext.handleException(RuntimeException(t))
  }

  override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
    // Forward the request up so Compose learns the list claimed the gesture and its own sheet-drag
    // yields. But don't call super: setting our own FLAG_DISALLOW_INTERCEPT would skip
    // onInterceptTouchEvent, which must keep firing to dispatch touches to JS (the reason #43716
    // added this override).
    //
    // Never forward a release after a claim in the same gesture. Compose's `AndroidView` interop
    // cancels this subtree when the flag goes true then false inside one move event: it dispatches
    // the move and consumes it on the initial pass, then reads that same consumption on the final
    // pass as "Compose claimed the gesture" and sends ACTION_CANCEL down here. `ReactEditText` makes
    // exactly that flip — it claims on ACTION_DOWN and releases on the first ACTION_MOVE — so a drag
    // that starts on a TextInput killed the hosted ScrollView. The release is meant for the React
    // Native ancestors inside this wrapper, which still get it; Compose clears its own flag when the
    // gesture ends.
    if (!disallowIntercept && forwardedDisallowIntercept) {
      return
    }
    forwardedDisallowIntercept = disallowIntercept
    parent?.requestDisallowInterceptTouchEvent(disallowIntercept)
  }

  // --- Parent face: catch the FlatList's scroll offers and relay them up via the child face. ---
  override fun onStartNestedScroll(child: View, target: View, axes: Int): Boolean =
    axes and ViewCompat.SCROLL_AXIS_VERTICAL != 0

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int) {
    super.onNestedScrollAccepted(child, target, axes)
    startNestedScroll(axes)
  }

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray) {
    // Expand path: offer the delta to the sheet (above us) before the list scrolls with the rest.
    dispatchNestedPreScroll(dx, dy, consumed, null)
    // Did the sheet move this frame? consumed[1] is what it consumed in y axis.
    sheetMovingOnLastDragFrame = consumed[1] != 0
  }

  override fun onNestedScroll(target: View, dxConsumed: Int, dyConsumed: Int, dxUnconsumed: Int, dyUnconsumed: Int) {
    // Collapse path: after the list scrolled what it could, hand the leftover up to the sheet.
    // Use the (…, type, consumed) variant so we can read how much the sheet ate (consumed[1]).
    val consumed = IntArray(2)
    dispatchNestedScroll(dxConsumed, dyConsumed, dxUnconsumed, dyUnconsumed, null, ViewCompat.TYPE_TOUCH, consumed)
    if (consumed[1] != 0) {
      sheetMovingOnLastDragFrame = true
    }
  }

  override fun onNestedPreFling(target: View, velocityX: Float, velocityY: Float): Boolean {
    // A real fling is being dispatched, so its settle is already in motion; note that so the
    // gentle-release fallback in onStopNestedScroll doesn't add a second, redundant settle.
    flingHandledThisGesture = true
    val composeConsumed = dispatchNestedPreFling(velocityX, velocityY)
    // RN's ScrollView wants a synchronous yes/no, but Compose's pre-fling is async (it returns false
    // now and settles later). So decide here: if the sheet was mid-move and this is an up-flick
    // (velocityY > 0), swallow the list's fling so the sheet finishes expanding. A down-flick passes
    // through so it can still settle/collapse.
    return composeConsumed || (sheetMovingOnLastDragFrame && velocityY > 0)
  }

  override fun onNestedFling(target: View, velocityX: Float, velocityY: Float, consumed: Boolean): Boolean =
    // Post-fling: hand the leftover flick up so the sheet can fling to its next anchor.
    dispatchNestedFling(velocityX, velocityY, consumed)

  override fun onStopNestedScroll(target: View) {
    // Must run BEFORE stopNestedScroll() so Compose is still our parent and can receive the fling.
    settleSheetIfNoFling()
    super.onStopNestedScroll(target)
    stopNestedScroll()
  }

  // A slow (sub-threshold) release never flings, so the sheet would hang where it was dragged. If the
  // sheet moved this gesture and no real fling settled it, dispatch a zero-velocity fling so the
  // holder snaps it to the nearest anchor.
  private fun settleSheetIfNoFling() {
    if (sheetMovingOnLastDragFrame && !flingHandledThisGesture) {
      flingHandledThisGesture = true
      dispatchNestedFling(0f, 0f, false)
    }
  }

  // --- Child face: the wrapper's upstream voice. The parent hooks above relay through these. ---
  // So we listen to ViewGroup nested scroll methods and call below methods from them,
  // which essentially converts regular Nested scrolling methods to NestedScrollingChild3.
  override fun setNestedScrollingEnabled(enabled: Boolean) {
    childHelper.isNestedScrollingEnabled = enabled
  }

  // Forwarding scroll to Compose only needs the helper's flag. Views that search for a scrolling
  // child, like Material's BottomSheetBehavior, read this method, so a host with nothing that
  // scrolls must not report that it scrolls.
  override fun isNestedScrollingEnabled(): Boolean =
    childHelper.isNestedScrollingEnabled && hasNestedScrollingDescendant(this)

  private fun hasNestedScrollingDescendant(group: ViewGroup): Boolean {
    for (index in 0 until group.childCount) {
      val child = group.getChildAt(index)
      if (child.isNestedScrollingEnabled) {
        return true
      }
      if (child is ViewGroup && hasNestedScrollingDescendant(child)) {
        return true
      }
    }
    return false
  }
  override fun startNestedScroll(axes: Int): Boolean = childHelper.startNestedScroll(axes)
  override fun startNestedScroll(axes: Int, type: Int): Boolean = childHelper.startNestedScroll(axes, type)
  override fun stopNestedScroll() = childHelper.stopNestedScroll()
  override fun stopNestedScroll(type: Int) = childHelper.stopNestedScroll(type)
  override fun hasNestedScrollingParent(): Boolean = childHelper.hasNestedScrollingParent()
  override fun hasNestedScrollingParent(type: Int): Boolean = childHelper.hasNestedScrollingParent(type)

  override fun dispatchNestedScroll(
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
    offsetInWindow: IntArray?
  ): Boolean = childHelper.dispatchNestedScroll(dxConsumed, dyConsumed, dxUnconsumed, dyUnconsumed, offsetInWindow)

  override fun dispatchNestedScroll(
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
    offsetInWindow: IntArray?,
    type: Int
  ): Boolean = childHelper.dispatchNestedScroll(dxConsumed, dyConsumed, dxUnconsumed, dyUnconsumed, offsetInWindow, type)

  override fun dispatchNestedScroll(
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
    offsetInWindow: IntArray?,
    type: Int,
    consumed: IntArray
  ) {
    childHelper.dispatchNestedScroll(dxConsumed, dyConsumed, dxUnconsumed, dyUnconsumed, offsetInWindow, type, consumed)
  }

  override fun dispatchNestedPreScroll(
    dx: Int,
    dy: Int,
    consumed: IntArray?,
    offsetInWindow: IntArray?
  ): Boolean = childHelper.dispatchNestedPreScroll(dx, dy, consumed, offsetInWindow)

  override fun dispatchNestedPreScroll(
    dx: Int,
    dy: Int,
    consumed: IntArray?,
    offsetInWindow: IntArray?,
    type: Int
  ): Boolean = childHelper.dispatchNestedPreScroll(dx, dy, consumed, offsetInWindow, type)

  override fun dispatchNestedFling(velocityX: Float, velocityY: Float, consumed: Boolean): Boolean =
    childHelper.dispatchNestedFling(velocityX, velocityY, consumed)

  override fun dispatchNestedPreFling(velocityX: Float, velocityY: Float): Boolean =
    childHelper.dispatchNestedPreFling(velocityX, velocityY)
}
