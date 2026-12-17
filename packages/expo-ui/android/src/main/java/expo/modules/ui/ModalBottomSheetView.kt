@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package expo.modules.ui

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Color
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.ScrollView
import android.view.inputmethod.InputMethodManager
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imeAnimationTarget
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalBottomSheetProperties
import androidx.compose.material3.contentColorFor
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.takeOrElse
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.AsyncFunctionHandle
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import kotlinx.coroutines.withContext
import kotlin.coroutines.cancellation.CancellationException

@OptimizedRecord
data class ModalBottomSheetPropertiesRecord(
  @Field val shouldDismissOnBackPress: Boolean = true,
  @Field val shouldDismissOnClickOutside: Boolean = true
) : Record

@OptimizedComposeProps
data class ModalBottomSheetViewProps(
  val skipPartiallyExpanded: Boolean = false,
  val initialFullyExpanded: Boolean = false,
  val containerColor: Color? = null,
  val contentColor: Color? = null,
  val scrimColor: Color? = null,
  val showDragHandle: Boolean = true,
  val sheetGesturesEnabled: Boolean = true,
  val contentWindowInsets: PaddingValuesRecord? = null,
  val properties: ModalBottomSheetPropertiesRecord = ModalBottomSheetPropertiesRecord(),
  val modifiers: ModifierList = emptyList()
) : ComposeProps

/**
 * True while the input method has an active connection to a view that accepts text, for example a
 * focused TextInput. `expo-dev-menu` makes the same check in `DevMenuFragment.onKeyUp`.
 */
private fun Activity.isAcceptingText(): Boolean {
  val inputMethodManager = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
  return inputMethodManager?.isAcceptingText == true
}

/**
 * Material3 shows [ModalBottomSheet] in its own dialog window. Android sends key events to the
 * focused window, so the activity does not get them while the sheet is open. Key triggers that
 * the activity owns then stop working, for example KEYCODE_MENU, which opens the dev menu.
 * React Native's own Modal sends every other key up to the activity for this reason. Do the same.
 *
 * Do not forward while a view in the sheet accepts text. React Native turns a double press of R
 * into a reload and only skips it when `Activity.getCurrentFocus()` is an EditText. That focus
 * belongs to the activity window, so it never sees a TextInput in the sheet's own dialog window.
 * Without this check, typing "rr" in a sheet TextInput reloads the app.
 */
@Composable
private fun ForwardKeyEventsToActivity(activity: Activity?) {
  val dialog = (LocalView.current.parent as? DialogWindowProvider)?.window?.callback as? Dialog
  if (dialog == null || activity == null) {
    return
  }

  DisposableEffect(dialog, activity) {
    dialog.setOnKeyListener { _, keyCode, event ->
      val isForwardable = event.action == KeyEvent.ACTION_UP &&
        keyCode != KeyEvent.KEYCODE_BACK &&
        keyCode != KeyEvent.KEYCODE_ESCAPE &&
        !activity.isAcceptingText()
      isForwardable && activity.onKeyUp(keyCode, event)
    }
    onDispose {
      dialog.setOnKeyListener(null)
    }
  }
}

/** The outermost vertical scroll view under [root], breadth first. */
private fun findScrollView(root: View): ScrollView? {
  val queue = ArrayDeque<View>()
  queue.add(root)
  while (queue.isNotEmpty()) {
    val view = queue.removeFirst()
    if (view is ScrollView) {
      return view
    }
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) {
        queue.add(view.getChildAt(i))
      }
    }
  }
  return null
}

/**
 * Keeps a focused text field in the sheet above the keyboard.
 *
 * The sheet's React Native content keeps the size React Native gave it, so the keyboard covers
 * the bottom of a scroll view in the sheet, and the scroll view can't scroll its last fields above
 * the keyboard. While the keyboard is up, this gives the outermost scroll view extra bottom room
 * for the part the keyboard covers, and scrolls the focused field into view.
 */
private class SheetKeyboardAvoidance(private val sheetView: View) {
  private var scrollView: ScrollView? = null
  private var originalPaddingBottom = 0
  private var originalClipToPadding = true

  /** [keyboardTop] is the keyboard's top edge in screen coordinates, or null when it is hidden. */
  fun update(keyboardTop: Int?) {
    if (keyboardTop == null) {
      restore()
      return
    }
    val scrollView = findScrollView(sheetView) ?: return
    if (this.scrollView !== scrollView) {
      restore()
      this.scrollView = scrollView
      originalPaddingBottom = scrollView.paddingBottom
      originalClipToPadding = scrollView.clipToPadding
    }
    val location = IntArray(2)
    scrollView.getLocationOnScreen(location)
    val covered = (location[1] + scrollView.height - keyboardTop).coerceAtLeast(0)
    scrollView.clipToPadding = false
    scrollView.setPadding(
      scrollView.paddingLeft,
      scrollView.paddingTop,
      scrollView.paddingRight,
      originalPaddingBottom + covered
    )
    reveal(keyboardTop)
  }

  /** Scrolls the focused view, if it is in the scroll view, above [keyboardTop] with a 16dp gap. */
  fun reveal(keyboardTop: Int) {
    val scrollView = scrollView ?: return
    val focused = sheetView.rootView.findFocus() ?: return
    var parent = focused.parent
    while (parent != null && parent !== scrollView) {
      parent = parent.parent
    }
    if (parent == null) {
      return
    }
    val location = IntArray(2)
    scrollView.getLocationOnScreen(location)
    val scrollTop = location[1]
    val visibleBottom = minOf(keyboardTop, scrollTop + scrollView.height)
    focused.getLocationOnScreen(location)
    val gap = (16 * sheetView.resources.displayMetrics.density).toInt()
    val fieldBottom = location[1] + focused.height + gap
    when {
      fieldBottom > visibleBottom -> scrollView.smoothScrollBy(0, fieldBottom - visibleBottom)
      location[1] < scrollTop -> scrollView.smoothScrollBy(0, location[1] - scrollTop)
    }
  }

  fun restore() {
    val scrollView = scrollView ?: return
    scrollView.setPadding(
      scrollView.paddingLeft,
      scrollView.paddingTop,
      scrollView.paddingRight,
      originalPaddingBottom
    )
    scrollView.clipToPadding = originalClipToPadding
    this.scrollView = null
  }
}

/** Runs [SheetKeyboardAvoidance] for the sheet's content while the keyboard is up. */
@Composable
private fun AvoidKeyboardInSheet() {
  val sheetView = LocalView.current
  val density = LocalDensity.current
  val avoidance = remember(sheetView) { SheetKeyboardAvoidance(sheetView) }
  val ime = WindowInsets.ime
  val imeTarget = WindowInsets.imeAnimationTarget
  // The keyboard has finished opening: its current height has reached the target height.
  val keyboardHeight by remember(ime, imeTarget, density) {
    derivedStateOf {
      val target = imeTarget.getBottom(density)
      if (target > 0 && ime.getBottom(density) == target) target else 0
    }
  }
  fun keyboardTop(height: Int): Int? {
    if (height == 0) {
      return null
    }
    val root = sheetView.rootView
    val location = IntArray(2)
    root.getLocationOnScreen(location)
    return location[1] + root.height - height
  }
  val currentKeyboardHeight by rememberUpdatedState(keyboardHeight)
  LaunchedEffect(keyboardHeight) {
    sheetView.post { avoidance.update(keyboardTop(keyboardHeight)) }
  }
  DisposableEffect(sheetView) {
    // Moving to another field while the keyboard is up (for example with the Next key).
    val listener = ViewTreeObserver.OnGlobalFocusChangeListener { _, _ ->
      keyboardTop(currentKeyboardHeight)?.let { top -> sheetView.post { avoidance.reveal(top) } }
    }
    sheetView.viewTreeObserver.addOnGlobalFocusChangeListener(listener)
    onDispose {
      sheetView.viewTreeObserver.removeOnGlobalFocusChangeListener(listener)
      avoidance.restore()
    }
  }
}

@Composable
fun FunctionalComposableScope.ModalBottomSheetContent(
  props: ModalBottomSheetViewProps,
  hide: AsyncFunctionHandle<Unit>,
  expand: AsyncFunctionHandle<Unit>,
  partialExpand: AsyncFunctionHandle<Unit>,
  onDismissRequest: () -> Unit
) {
  val sheetState = rememberModalBottomSheetState(props.skipPartiallyExpanded)
  val scope = rememberCoroutineScope()

  hide.handle {
    try {
      withContext(scope.coroutineContext) {
        sheetState.hide()
      }
    } catch (_: CancellationException) {
      // Swipe-dismiss may cancel the coroutine scope while hide() is in-flight.
      // Swallowing the exception avoids an unhandled promise rejection on the JS side.
    }
  }

  expand.handle {
    try {
      withContext(scope.coroutineContext) {
        sheetState.expand()
      }
    } catch (_: CancellationException) {
      // Swipe-dismiss may cancel the coroutine scope while expand() is in-flight.
      // Swallowing the exception avoids an unhandled promise rejection on the JS side.
    }
  }

  partialExpand.handle {
    try {
      withContext(scope.coroutineContext) {
        sheetState.partialExpand()
      }
    } catch (_: CancellationException) {
      // Swipe-dismiss may cancel the coroutine scope while partialExpand() is in-flight.
      // Swallowing the exception avoids an unhandled promise rejection on the JS side.
    }
  }

  val resolvedContainerColor = props.containerColor.composeOrNull ?: BottomSheetDefaults.ContainerColor
  // Material3 themes the sheet window's system bars from the content color, so it has to contrast
  // with the container color. contentColorFor() returns LocalContentColor for a container color that
  // is not a color-scheme role, and that is black outside a Surface. A dark custom container color
  // then asked for light system bars, which turned the navigation bar white.
  val resolvedContentColor = props.contentColor.composeOrNull
    ?: MaterialTheme.colorScheme.contentColorFor(resolvedContainerColor).takeOrElse {
      if (resolvedContainerColor.luminance() > 0.5f) {
        ComposeColor.Black
      } else {
        ComposeColor.White
      }
    }
  val resolvedScrimColor = props.scrimColor.composeOrNull ?: BottomSheetDefaults.ScrimColor
  val dragHandleSlotView = findChildSlotView(view, "dragHandle")
  val layoutDirection = LocalLayoutDirection.current
  val contentWindowInsets = props.contentWindowInsets?.toPaddingValues()?.let {
    WindowInsets(
      left = it.calculateLeftPadding(layoutDirection),
      top = it.calculateTopPadding(),
      right = it.calculateRightPadding(layoutDirection),
      bottom = it.calculateBottomPadding()
    )
  }

  ModalBottomSheet(
    sheetState = sheetState,
    onDismissRequest = onDismissRequest,
    containerColor = resolvedContainerColor,
    contentColor = resolvedContentColor,
    scrimColor = resolvedScrimColor,
    sheetGesturesEnabled = props.sheetGesturesEnabled,
    dragHandle = when {
      dragHandleSlotView != null -> {
        { with(UIComposableScope()) { with(dragHandleSlotView) { Content() } } }
      }
      props.showDragHandle -> {
        { BottomSheetDefaults.DragHandle() }
      }
      else -> null
    },
    contentWindowInsets = { contentWindowInsets ?: BottomSheetDefaults.modalWindowInsets },
    properties = ModalBottomSheetProperties(
      shouldDismissOnBackPress = props.properties.shouldDismissOnBackPress,
      shouldDismissOnClickOutside = props.properties.shouldDismissOnClickOutside
    ),
    modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  ) {
    ForwardKeyEventsToActivity(appContext.currentActivity)
    AvoidKeyboardInSheet()
    Children(UIComposableScope(), filter = { !isSlotView(it) })
  }

  LaunchedEffect(Unit) {
    if (props.initialFullyExpanded && !props.skipPartiallyExpanded) {
      try {
        sheetState.expand()
      } catch (_: CancellationException) {
        // Dismissal can cancel the expand animation.
      } catch (_: Exception) {
        // Expanded anchor may be unreachable; never crash the view.
      }
    }
  }
}
