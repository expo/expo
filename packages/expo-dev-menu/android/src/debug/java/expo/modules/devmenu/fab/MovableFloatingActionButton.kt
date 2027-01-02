package expo.modules.devmenu.fab

import android.annotation.SuppressLint
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import expo.modules.devmenu.compose.DevMenuState
import expo.modules.devmenu.launch.DevMenuLaunchOverrides
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val FabDefaultSize = DpSize(52.dp, 94.dp)
private val FabContentSize = DpSize(52.dp, 52.dp)
private val Margin = 16.dp
private val ClickDragTolerance = 10.dp

@SuppressLint("UnusedBoxWithConstraintsScope")
@Composable
fun MovableFloatingActionButton(
  state: DevMenuState,
  modifier: Modifier = Modifier,
  margin: Dp = Margin,
  onPress: () -> Unit = {}
) {
  var showLabel by remember { mutableStateOf(true) }

  LaunchedEffect(Unit) {
    delay(10_000)
    showLabel = false
  }

  BoxWithConstraints(
    modifier = modifier
      .safeDrawingPadding()
      .fillMaxSize()
  ) {
    val density = LocalDensity.current
    val dragThresholdPx = with(density) { ClickDragTolerance.toPx() }
    val effectiveFabSize = if (showLabel) {
      FabDefaultSize
    } else {
      FabContentSize
    }
    val totalFabSize = DpSize(effectiveFabSize.width + margin * 2, effectiveFabSize.height + margin * 2)
    val totalFabSizePx = with(density) {
      Offset(totalFabSize.width.toPx(), totalFabSize.height.toPx())
    }
    val fabPressableSizeWithMargin = DpSize(FabContentSize.width + margin * 2, FabContentSize.height + margin * 2)
    val fabPressableSizeWithMarginPx = with(density) {
      Offset(fabPressableSizeWithMargin.width.toPx(), fabPressableSizeWithMargin.height.toPx())
    }

    val bounds = Offset(
      x = constraints.maxWidth - fabPressableSizeWithMarginPx.x,
      y = constraints.maxHeight - fabPressableSizeWithMarginPx.y
    )

    val halfFab = Offset(totalFabSizePx.x / 2f, totalFabSizePx.y / 2f)
    val dragBounds = Rect(
      left = -halfFab.x,
      top = -halfFab.y,
      right = maxOf(0f, bounds.x) + halfFab.x,
      bottom = maxOf(0f, bounds.y) + halfFab.y
    )

    val fab = rememberFabState(bounds)

    val isFabDisplayable = state.showFab &&
      state.isOnboardingFinished &&
      DevMenuLaunchOverrides.canShowFab &&
      !state.isInPictureInPictureMode &&
      bounds.x >= 0f &&
      bounds.y >= 0f

    val previousBounds = rememberPrevious(bounds)
    val velocityTracker = remember { ExpoVelocityTracker() }

    LaunchedEffect(state.isOpen) {
      if (state.isOpen) {
        if (!fab.isOffScreen) {
          fab.restingOffset = fab.animatedOffset.value
        }
        fab.isOffScreen = true
        val isOnLeftSide = fab.restingOffset.x < fab.fabAreaBounds.x / 2f
        val offScreenX = if (isOnLeftSide) {
          -totalFabSizePx.x
        } else {
          constraints.maxWidth.toFloat()
        }
        fab.animatedOffset.animateTo(
          targetValue = Offset(offScreenX, fab.restingOffset.y),
          animationSpec = tween(durationMillis = 500)
        )
      } else if (fab.isOffScreen) {
        fab.animatedOffset.animateTo(
          targetValue = fab.restingOffset,
          animationSpec = spring(
            dampingRatio = 0.6f,
            stiffness = Spring.StiffnessLow
          )
        )
        fab.isOffScreen = false
        fab.onInteraction()
      }
    }

    LaunchedEffect(bounds.x, bounds.y) {
      val prev = previousBounds ?: return@LaunchedEffect
      if (prev == bounds || bounds.x < 0f || bounds.y < 0f) {
        return@LaunchedEffect
      }
      val sourceOffset = if (fab.isOffScreen || state.isOpen) {
        fab.restingOffset
      } else {
        fab.animatedOffset.value
      }
      val scaled = scaleOffsetForBoundsChange(
        oldOffset = sourceOffset,
        previousBounds = prev,
        newBounds = fab.fabAreaBounds
      )
      val newTarget = calculateTargetPosition(
        currentPosition = scaled,
        velocity = ExpoVelocityTracker.PointF(0f, 0f),
        bounds = fab.fabAreaBounds,
        totalFabWidth = totalFabSizePx.x
      )

      if (fab.isOffScreen || state.isOpen) {
        fab.restingOffset = newTarget
        val isOnLeftSide = newTarget.x < fab.fabAreaBounds.x / 2f
        val offScreenX = if (isOnLeftSide) {
          -totalFabSizePx.x
        } else {
          constraints.maxWidth.toFloat()
        }
        fab.animatedOffset.snapTo(Offset(offScreenX, newTarget.y))
      } else {
        fab.animatedOffset.snapTo(newTarget)
      }
    }

    AnimatedVisibility(
      visible = isFabDisplayable,
      enter = fadeIn(),
      exit = fadeOut()
    ) {
      Box(
        modifier = Modifier
          .absoluteOffset { fab.animatedOffset.value.toIntOffset() }
          .size(totalFabSize)
          .padding(margin)
          .semantics {
            role = Role.Button
            contentDescription = "Open developer menu"
            onClick {
              onPress()
              true
            }
          }
          .pointerInput(bounds.x, bounds.y, dragThresholdPx) {
            coroutineScope {
              while (true) {
                awaitPointerEventScope {
                  val firstDown = awaitFirstDown(requireUnconsumed = false)
                  val pointerId = firstDown.id
                  fab.isPressed = true
                  fab.isDragging = false
                  fab.onInteraction()

                  launch {
                    fab.animatedOffset.stop()
                  }

                  var dragDistance = 0f
                  var dragOffset = fab.animatedOffset.value

                  drag(pointerId) { change ->
                    dragOffset = (dragOffset + change.positionChange())
                      .coerceIn(dragBounds)
                    dragDistance += change.positionChange().getDistance()
                    velocityTracker.registerPosition(dragOffset.x, dragOffset.y)

                    if (dragDistance >= dragThresholdPx) {
                      fab.isDragging = true
                      launch {
                        fab.animatedOffset.animateTo(dragOffset)
                      }
                    }
                  }

                  fab.isPressed = false
                  fab.isDragging = false
                  fab.onInteraction()

                  if (dragDistance < dragThresholdPx) {
                    velocityTracker.clear()
                    onPress()
                  } else {
                    handleRelease(fab, velocityTracker, totalFabSizePx)
                  }
                }
              }
            }
          }
      ) {
        FloatingActionButtonContent(
          isPressed = fab.isPressed,
          isDragging = fab.isDragging,
          isIdle = fab.isIdle,
          showLabel = showLabel,
          modifier = Modifier.fillMaxSize()
        )
      }
    }
  }
}

private fun CoroutineScope.handleRelease(
  fab: FabState,
  velocityTracker: ExpoVelocityTracker,
  totalFabSizePx: Offset
) {
  val velocity = velocityTracker.calculateVelocity()
  val newOffset = calculateTargetPosition(
    currentPosition = fab.animatedOffset.value,
    velocity = velocity,
    bounds = fab.fabAreaBounds,
    totalFabWidth = totalFabSizePx.x
  )

  velocityTracker.clear()
  launch {
    fab.animatedOffset.animateTo(
      targetValue = newOffset,
      animationSpec = spring(
        dampingRatio = 0.65f,
        stiffness = Spring.StiffnessLow
      ),
      initialVelocity = Offset(velocity.x, velocity.y)
    )
    fab.savePosition(newOffset)
  }
}
