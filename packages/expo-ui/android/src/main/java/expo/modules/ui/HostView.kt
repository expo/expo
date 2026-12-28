@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.ui

import android.annotation.SuppressLint
import android.content.Context
import android.view.MotionEvent
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.facebook.react.uimanager.events.NativeGestureUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ComposableScope
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.ExpoComposeView
import expo.modules.kotlin.views.OptimizedComposeProps
import expo.modules.ui.colors.isDynamicColorSupported
import expo.modules.ui.colors.seedColorScheme
import expo.modules.ui.colors.withOverrides

internal enum class ExpoLayoutDirection(val value: String) : Enumerable {
  LeftToRight("leftToRight"),
  RightToLeft("rightToLeft");

  fun toLayoutDirection(): LayoutDirection {
    return when (this) {
      LeftToRight -> LayoutDirection.Ltr
      RightToLeft -> LayoutDirection.Rtl
    }
  }
}

@OptimizedComposeProps
internal data class HostProps(
  val colorScheme: MutableState<ExpoColorScheme?> = mutableStateOf(null),
  val seedColor: MutableState<android.graphics.Color?> = mutableStateOf(null),
  val contrastLevel: MutableState<Double?> = mutableStateOf(null),
  val colorOverrides: MutableState<Map<String, android.graphics.Color>?> = mutableStateOf(null),
  val layoutDirection: MutableState<ExpoLayoutDirection> = mutableStateOf(ExpoLayoutDirection.LeftToRight),
  val useViewportSizeMeasurement: MutableState<Boolean> = mutableStateOf(false),
  val ignoreSafeAreaKeyboardInsets: MutableState<Boolean> = mutableStateOf(false),
  val matchContentsHorizontal: MutableState<Boolean?> = mutableStateOf(null),
  val matchContentsVertical: MutableState<Boolean?> = mutableStateOf(null),
  val fitContentsHorizontal: MutableState<Boolean?> = mutableStateOf(null),
  val fitContentsVertical: MutableState<Boolean?> = mutableStateOf(null)
) : ComposeProps

internal enum class ExpoColorScheme(val value: String) : Enumerable {
  LIGHT("light"),
  DARK("dark");

  fun toColorScheme(context: Context): ColorScheme {
    return when (this) {
      LIGHT -> if (isDynamicColorSupported) {
        dynamicLightColorScheme(context)
      } else {
        lightColorScheme()
      }
      DARK -> if (isDynamicColorSupported) {
        dynamicDarkColorScheme(context)
      } else {
        darkColorScheme()
      }
    }
  }

  companion object {
    fun defaultColorScheme(context: Context, isSystemInDarkTheme: Boolean): ColorScheme {
      return if (isDynamicColorSupported) {
        if (isSystemInDarkTheme) {
          dynamicDarkColorScheme(context)
        } else {
          dynamicLightColorScheme(context)
        }
      } else {
        if (isSystemInDarkTheme) {
          darkColorScheme()
        } else {
          lightColorScheme()
        }
      }
    }
  }
}

@SuppressLint("ViewConstructor")
internal class HostView(context: Context, appContext: AppContext) :
  ExpoComposeView<HostProps>(context, appContext, withHostingView = true) {
  override val props = HostProps()
  private val onLayoutContent by EventDispatcher<LayoutContentEvent>()
  private var lastDispatchedContentSize: IntSize? = null
  private var lastFitContentsStyleSize: Pair<Double?, Double?>? = null
  private var isMeasuringToFitContents = false
  private var pendingFitContentsLayout: Pair<IntSize, Density>? = null

  // The size a child fraction was resolved against, in dp.
  // matchContents would otherwise publish the percentage result and the next pass divides it again.
  private var percentageBaseWidthDp: Double? = null
  private var percentageBaseHeightDp: Double? = null

  /**
   * True while this view passes down an `ACTION_CANCEL` that came from its React Native parent,
   * not from a Compose gesture detector. React Native already owns that gesture: the usual cause is
   * the JS responder's view intercepting the stream, which cancels its native children.
   */
  internal var isDispatchingCancelFromParent = false
    private set

  // Set by a hosted `RNHostView` under the down. That content handles its touches in JS.
  internal var reactNativeContentHit = false
  private var ownsNativeGesture = false

  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
      reactNativeContentHit = false
      ownsNativeGesture = false
    }

    val handled = if (ev.actionMasked != MotionEvent.ACTION_CANCEL) {
      super.dispatchTouchEvent(ev)
    } else {
      isDispatchingCancelFromParent = true
      try {
        super.dispatchTouchEvent(ev)
      } finally {
        isDispatchingCancelFromParent = false
      }
    }

    when (ev.actionMasked) {
      // Compose only handles a down that a touch handler is under, like a native view.
      // Then cancel the JS touch, so a JS responder around this view can't take the gesture.
      MotionEvent.ACTION_DOWN -> if (handled && !reactNativeContentHit) {
        ownsNativeGesture = true
        NativeGestureUtil.notifyNativeGestureStarted(this, ev)
      }
      // On a cancel, a native parent like a scroll view took over and ends the gesture itself.
      MotionEvent.ACTION_UP -> if (ownsNativeGesture) {
        ownsNativeGesture = false
        NativeGestureUtil.notifyNativeGestureEnded(this, ev)
      }
    }
    return handled
  }

  @Composable
  override fun ComposableScope.Content() {
    val context = LocalContext.current
    val isDark = when (props.colorScheme.value) {
      ExpoColorScheme.DARK -> true
      ExpoColorScheme.LIGHT -> false
      null -> isSystemInDarkTheme()
    }
    val seedArgb = props.seedColor.value?.composeOrNull?.toArgb()
    val contrastLevel = props.contrastLevel.value
    val seededScheme = remember(seedArgb, isDark, contrastLevel) {
      seedArgb?.let { seedColorScheme(it, isDark, contrastLevel) }
    }
    val baseColorScheme = seededScheme
      ?: props.colorScheme.value?.toColorScheme(context)
      ?: ExpoColorScheme.defaultColorScheme(context, isSystemInDarkTheme())
    val colorScheme = baseColorScheme.withOverrides(props.colorOverrides.value.orEmpty())
    val layoutDirection = props.layoutDirection.value.toLayoutDirection()

    // Material3's `MaterialTheme` does not provide `LocalContentColor` — only `Surface` does — so
    // without this a `Text` or `Icon` with no explicit color falls back to the `Color.Black`
    // default of `LocalContentColor` and is unreadable in the dark color scheme.
    CompositionLocalProvider(
      LocalLayoutDirection provides layoutDirection,
      LocalContentColor provides colorScheme.onSurface
    ) {
      MaterialExpressiveTheme(colorScheme = colorScheme) {
        MaybeMatchContentsLayout {
          Children(this@Content)
        }
      }
    }
  }

  @Composable
  private fun MaybeMatchContentsLayout(content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val configuration = LocalConfiguration.current
    val layoutDirection = LocalLayoutDirection.current

    val screenWidthPx = with(density) { configuration.screenWidthDp.dp.roundToPx() }
    val screenHeightPx = with(density) { configuration.screenHeightDp.dp.roundToPx() }

    val baseInsets = WindowInsets.systemBars.union(WindowInsets.displayCutout)
    val viewportInsets = if (props.ignoreSafeAreaKeyboardInsets.value) {
      baseInsets
    } else {
      baseInsets.union(WindowInsets.ime)
    }

    val safeWidthPx = (screenWidthPx - baseInsets.getLeft(density, layoutDirection) - baseInsets.getRight(density, layoutDirection))
      .coerceAtLeast(0)
    val safeHeightPx = (screenHeightPx - viewportInsets.getTop(density) - viewportInsets.getBottom(density))
      .coerceAtLeast(0)

    Layout(
      modifier = Modifier
        .then(
          if (props.matchContentsHorizontal.value == true || props.fitContentsHorizontal.value == true) {
            Modifier.wrapContentWidth()
          } else {
            Modifier
          }
        )
        .then(
          if (props.matchContentsVertical.value == true || props.fitContentsVertical.value == true) {
            Modifier.wrapContentHeight()
          } else {
            Modifier
          }
        )
        .onSizeChanged { size -> dispatchOnLayoutContent(size, density) },
      content = content
    ) { measurables, constraints ->
      val useViewportSizeMeasurement = props.useViewportSizeMeasurement.value

      // useViewportSizeMeasurement: clamp Infinity/0 maxConstraints to the safe area so the
      // content has a concrete size to fill.
      // matchContents: pass through, so children measure
      // at intrinsic size (the unbounded constraint comes from onMeasure's UNSPECIFIED).
      val boundedConstraints = Constraints(
        minWidth = constraints.minWidth,
        maxWidth = if (useViewportSizeMeasurement &&
          (constraints.maxWidth == Constraints.Infinity || constraints.maxWidth == 0)
        ) {
          safeWidthPx
        } else {
          constraints.maxWidth
        },
        minHeight = constraints.minHeight,
        maxHeight = if (useViewportSizeMeasurement &&
          (constraints.maxHeight == Constraints.Infinity || constraints.maxHeight == 0)
        ) {
          safeHeightPx
        } else {
          constraints.maxHeight
        }
      )
      // `measure` does not read a child percentage, so apply it here when this host
      // has a size on that axis. A child with no percentage keeps these constraints.
      // Compose Row and Column do not read that percentage.
      val definiteWidth = boundedConstraints.maxWidth.takeIf {
        it != Constraints.Infinity && (boundedConstraints.minWidth == it || useViewportSizeMeasurement)
      }
      val definiteHeight = boundedConstraints.maxHeight.takeIf {
        it != Constraints.Infinity && (boundedConstraints.minHeight == it || useViewportSizeMeasurement)
      }
      val placeables = measurables.map {
        measureUniversalChild(it, boundedConstraints, definiteWidth, definiteHeight)
      }

      val contentWidthPx = placeables.maxOfOrNull { it.width } ?: 0
      val contentHeightPx = placeables.maxOfOrNull { it.height } ?: 0
      // A child percentage is a fraction of the safe area proposed above.
      // Publishing that result as the view size makes the next pass resolve it again.
      val widthFromPercentage = definiteWidth != null && measurables.any {
        it.parentData.asUniversalLayoutParentData().dimensions.widthFraction != null
      }
      val heightFromPercentage = definiteHeight != null && measurables.any {
        it.parentData.asUniversalLayoutParentData().dimensions.heightFraction != null
      }
      // setStyleSize replaces the pending setViewSize flush.
      // Publish this base for a viewport fraction so both updates describe the same size.
      percentageBaseWidthDp = if (useViewportSizeMeasurement && widthFromPercentage && definiteWidth != null) {
        with(density) { definiteWidth.toDp().value.toDouble() }
      } else {
        null
      }
      percentageBaseHeightDp = if (useViewportSizeMeasurement && heightFromPercentage && definiteHeight != null) {
        with(density) { definiteHeight.toDp().value.toDouble() }
      } else {
        null
      }

      if (useViewportSizeMeasurement && (constraints.maxWidth == 0 || constraints.maxHeight == 0)) {
        with(density) {
          val widthDp = if (widthFromPercentage) {
            safeWidthPx.toDp().value.toDouble()
          } else {
            contentWidthPx.toDp().value.toDouble()
          }
          val heightDp = if (heightFromPercentage) {
            safeHeightPx.toDp().value.toDouble()
          } else {
            contentHeightPx.toDp().value.toDouble()
          }

          shadowNodeProxy.setViewSize(
            if (constraints.maxWidth == 0) {
              widthDp
            } else {
              Double.NaN
            },
            if (constraints.maxHeight == 0) {
              heightDp
            } else {
              Double.NaN
            }
          )
        }
      }

      layout(contentWidthPx, contentHeightPx) {
        placeables.forEach { child ->
          child.placeRelative(0, 0)
        }
      }
    }
  }

  private fun dispatchOnLayoutContent(size: IntSize, density: Density) {
    if (isMeasuringToFitContents) {
      // `measureToFitContents` measures more than once. Only the size of the last pass is sent.
      pendingFitContentsLayout = size to density
      return
    }
    if (lastDispatchedContentSize == size) {
      return
    }
    lastDispatchedContentSize = size

    val matchContentsHorizontal = this.props.matchContentsHorizontal.value
    val matchContentsVertical = this.props.matchContentsVertical.value

    with(density) {
      val width = size.width.toDp().value
      val height = size.height.toDp().value

      // `measureToFitContents` sends the style size of a `fitContents` host.
      if (!fitsContents() && (matchContentsHorizontal == true || matchContentsVertical == true)) {
        val styleWidth = if (matchContentsHorizontal == true) {
          percentageBaseWidthDp ?: width.takeIf { it > 0 }?.toDouble()
        } else {
          null
        }
        val styleHeight = if (matchContentsVertical == true) {
          percentageBaseHeightDp ?: height.takeIf { it > 0 }?.toDouble()
        } else {
          null
        }
        shadowNodeProxy.setStyleSize(styleWidth, styleHeight)
      }

      // `onSizeChanged` runs inside the Compose measure pass. Emitting the event here reaches
      // Fabric event listeners synchronously (e.g. reanimated's `onEventDispatch` hook), which
      // can flush mount items and re-enter `onMeasure` of a view that is mid-measure — Compose
      // then throws "performMeasureAndLayout called during measure layout" and takes down the
      // ReactHost. Post the dispatch so it runs after the measure pass completes.
      // See https://github.com/expo/expo/issues/47625.
      post { onLayoutContent(LayoutContentEvent(width.toDouble(), height.toDouble())) }
    }
  }

  private fun fitsContents(): Boolean {
    return props.useViewportSizeMeasurement.value != true &&
      (props.fitContentsHorizontal.value == true || props.fitContentsVertical.value == true)
  }

  /**
   * Measures the content at its ideal size on each fit axis, and again within the size that Yoga
   * gave this view when the ideal size is larger, so a label truncates or wraps. Yoga gets the ideal
   * size. The host's `flexShrink` and `maxWidth` or `maxHeight` then decide how much of it the host
   * gets, so the ideal size must not be replaced by the smaller measured size.
   */
  private fun measureToFitContents(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    isMeasuringToFitContents = true
    try {
      measureContentToFit(widthMeasureSpec, heightMeasureSpec)
    } finally {
      isMeasuringToFitContents = false
    }
    pendingFitContentsLayout?.let { (size, density) ->
      pendingFitContentsLayout = null
      dispatchOnLayoutContent(size, density)
    }
  }

  private fun measureContentToFit(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val fitHorizontal = props.fitContentsHorizontal.value == true
    val fitVertical = props.fitContentsVertical.value == true
    val matchHorizontal = props.matchContentsHorizontal.value == true
    val matchVertical = props.matchContentsVertical.value == true
    val unspecified = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
    val heightSpecForWidth = if (fitVertical || matchVertical) {
      unspecified
    } else {
      heightMeasureSpec
    }

    super.onMeasure(
      if (fitHorizontal || matchHorizontal) {
        unspecified
      } else {
        widthMeasureSpec
      },
      heightSpecForWidth
    )
    if (!isAttachedToWindow) {
      // `ExpoComposeView` skips the measure while detached and measures again on attach.
      return
    }
    val composeView = findComposeView()
    val idealWidth = composeView.measuredWidth

    val widthLimit = measureSpecLimit(widthMeasureSpec)
    // Before Yoga gets the first style size, it can give the host a size of 0. A height measured
    // at a width of 0 is the height of a label with one character on each line.
    if (fitHorizontal && widthLimit != null && widthLimit > 0 && idealWidth > widthLimit) {
      super.onMeasure(MeasureSpec.makeMeasureSpec(widthLimit, MeasureSpec.AT_MOST), heightSpecForWidth)
    }
    val idealHeight = composeView.measuredHeight

    val heightLimit = measureSpecLimit(heightMeasureSpec)
    if (fitVertical && heightLimit != null && heightLimit > 0 && idealHeight > heightLimit) {
      super.onMeasure(
        MeasureSpec.makeMeasureSpec(composeView.measuredWidth, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(heightLimit, MeasureSpec.AT_MOST)
      )
    }

    val density = resources.displayMetrics.density
    val styleWidth = when {
      fitHorizontal -> idealWidth
      matchHorizontal -> composeView.measuredWidth
      else -> null
    }?.let { (it / density).toDouble() }
    val styleHeight = when {
      fitVertical -> idealHeight
      matchVertical -> composeView.measuredHeight
      else -> null
    }?.let { (it / density).toDouble() }
    val styleSize = styleWidth to styleHeight
    if (styleSize != lastFitContentsStyleSize) {
      lastFitContentsStyleSize = styleSize
      // Applied before the next draw, so the host does not show at the old size first.
      shadowNodeProxy.setStyleSize(styleWidth, styleHeight)
    }
  }

  private fun measureSpecLimit(measureSpec: Int): Int? {
    return if (MeasureSpec.getMode(measureSpec) == MeasureSpec.UNSPECIFIED) {
      null
    } else {
      MeasureSpec.getSize(measureSpec)
    }
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    if (fitsContents()) {
      measureToFitContents(widthMeasureSpec, heightMeasureSpec)
      return
    }
    val matchContentsHorizontal = props.matchContentsHorizontal.value
    val matchContentsVertical = props.matchContentsVertical.value

    // Measure with UNSPECIFIED to get intrinsic size for matchContents
    if (matchContentsHorizontal == true || matchContentsVertical == true) {
      val widthSpec = if (matchContentsHorizontal == true) {
        MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
      } else {
        widthMeasureSpec
      }
      val heightSpec = if (matchContentsVertical == true) {
        MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
      } else {
        heightMeasureSpec
      }
      super.onMeasure(widthSpec, heightSpec)
    } else {
      super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }
  }

  internal fun onViewDidUpdateProps() {
    val matchContentsHorizontal = props.matchContentsHorizontal.value
    val matchContentsVertical = props.matchContentsVertical.value
    val composeView = findComposeView()
    composeView.layoutParams = LayoutParams(
      if (matchContentsHorizontal == true || props.fitContentsHorizontal.value == true) {
        LayoutParams.WRAP_CONTENT
      } else {
        LayoutParams.MATCH_PARENT
      },
      if (matchContentsVertical == true || props.fitContentsVertical.value == true) {
        LayoutParams.WRAP_CONTENT
      } else {
        LayoutParams.MATCH_PARENT
      }
    )
  }

  private fun findComposeView(): ComposeView {
    for (i in childCount - 1 downTo 0) {
      val child = getChildAt(i) as? ComposeView
      if (child != null) {
        return child
      }
    }
    throw IllegalStateException("No ComposeView found in HostView")
  }
}

@OptimizedRecord
internal data class LayoutContentEvent(
  @Field
  val width: Double?,

  @Field
  val height: Double?
) : Record
