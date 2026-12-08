package expo.modules.devmenu.compose.ui

import android.os.Build
import android.view.KeyEvent
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import com.composables.core.ModalBottomSheet
import com.composables.core.ModalBottomSheetState
import com.composables.core.Scrim
import com.composables.core.Sheet
import com.composables.core.SheetDetent
import com.composables.core.SheetDetent.Companion.Hidden
import com.composables.core.rememberModalBottomSheetState
import com.composeunstyled.LocalModalWindow
import expo.modules.devmenu.compose.newtheme.NewAppTheme
import expo.modules.devmenu.compose.primitives.Surface
import expo.modules.devmenu.detectors.InterceptingWindowCallback

val Peek = SheetDetent(identifier = "peek") { containerHeight, sheetHeight ->
  containerHeight * 0.6f
}

val Full = SheetDetent(identifier = "full") { containerHeight, sheetHeight ->
  containerHeight * 0.95f
}

@Composable
fun rememberBottomSheetState() = rememberModalBottomSheetState(
  initialDetent = Hidden,
  detents = listOf(Hidden, Peek, Full)
)

@Composable
fun BottomSheetScaffold(
  state: ModalBottomSheetState,
  onDismiss: () -> Unit = {},
  onMenuKeyPress: () -> Boolean = { false },
  handleBackPress: Boolean = false,
  onBackPress: () -> Unit = {},
  header: @Composable () -> Unit = {},
  content: @Composable () -> Unit
) {
  val scrollState = rememberScrollState()

  LaunchedEffect(state.currentDetent) {
    if (state.currentDetent == Hidden) {
      scrollState.scrollTo(0)
    }
  }

  ModalBottomSheet(
    state = state,
    onDismiss = onDismiss
  ) {
    val modalWindow = LocalModalWindow.current
    val currentOnMenuKeyPress by rememberUpdatedState(onMenuKeyPress)
    val currentHandleBackPress by rememberUpdatedState(handleBackPress)
    val currentOnBackPress by rememberUpdatedState(onBackPress)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && handleBackPress) {
      DisposableEffect(modalWindow) {
        val dispatcher = modalWindow.onBackInvokedDispatcher
        val callback = OnBackInvokedCallback {
          currentOnBackPress()
        }
        dispatcher.registerOnBackInvokedCallback(
          OnBackInvokedDispatcher.PRIORITY_OVERLAY,
          callback
        )
        onDispose {
          dispatcher.unregisterOnBackInvokedCallback(callback)
        }
      }
    }

    DisposableEffect(modalWindow) {
      val originalCallback = modalWindow.callback
      val intercepting = InterceptingWindowCallback(
        wrapped = originalCallback,
        threeFingerLongPressDetector = null,
        keyEventDispatcher = { event ->
          event.keyCode == KeyEvent.KEYCODE_MENU && currentOnMenuKeyPress()
        },
        shouldConsumeBackKey = { currentHandleBackPress },
        onBackKeyPress = { currentOnBackPress() }
      )
      modalWindow.callback = intercepting
      onDispose {
        intercepting.updateKeyEventDispatcher(null)
        intercepting.clearBackHandler()
        if (modalWindow.callback === intercepting) {
          modalWindow.callback = originalCallback
        }
      }
    }

    Scrim()
    Sheet(
      modifier = Modifier
        .statusBarsPadding()
        .widthIn(max = 600.dp)
        .fillMaxWidth()
        .clip(
          RoundedCornerShape(
            topStart = NewAppTheme.borderRadius.xxxl,
            topEnd = NewAppTheme.borderRadius.xxxl
          )
        )
        .background(NewAppTheme.colors.background.default)
    ) {
      Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
          .fillMaxWidth()
          .navigationBarsPadding()
          .padding(bottom = NewAppTheme.spacing.`5`)
      ) {
        Box(modifier = Modifier.padding(NewAppTheme.spacing.`4`)) {
          header()
        }

        Surface(
          color = NewAppTheme.colors.background.default,
          modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(scrollState)
        ) {
          Box(
            modifier = Modifier
              .padding(horizontal = NewAppTheme.spacing.`4`)
          ) {
            content()
          }
        }
      }
    }
  }
}
