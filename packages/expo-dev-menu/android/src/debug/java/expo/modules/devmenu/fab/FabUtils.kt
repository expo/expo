package expo.modules.devmenu.fab

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.unit.IntOffset
import expo.modules.devmenu.fab.ExpoVelocityTracker.PointF
import kotlin.math.roundToInt

/**
 * Finds an appropriate resting position for the fab based on its position velocity and bounds.
 */
internal fun calculateTargetPosition(
  currentPosition: Offset,
  velocity: PointF,
  bounds: Offset,
  totalFabWidth: Float,
  minY: Float = 0f
): Offset {
  val momentumOffsetX = velocity.x / 10f
  val momentumOffsetY = velocity.y / 10f
  val estimatedX = currentPosition.x + momentumOffsetX
  val safeMaxX = maxOf(0f, bounds.x)
  val safeMaxY = maxOf(minY, bounds.y)
  val targetX = if (estimatedX < safeMaxX / 2f) {
    0f
  } else {
    safeMaxX
  }
  val targetY = currentPosition.y + momentumOffsetY
  return Offset(targetX, targetY)
    .coerceIn(minY = minY, maxX = safeMaxX, maxY = safeMaxY)
}

internal fun scaleOffsetForBoundsChange(
  oldOffset: Offset,
  previousBounds: Offset,
  newBounds: Offset
): Offset {
  val safeNewX = maxOf(0f, newBounds.x)
  val safeNewY = maxOf(0f, newBounds.y)
  val newX = if (previousBounds.x > 0f) {
    (oldOffset.x / previousBounds.x) * safeNewX
  } else {
    oldOffset.x.coerceIn(0f, safeNewX)
  }
  val newY = if (previousBounds.y > 0f) {
    (oldOffset.y / previousBounds.y) * safeNewY
  } else {
    oldOffset.y.coerceIn(0f, safeNewY)
  }
  return Offset(newX, newY)
}

internal fun Offset.toIntOffset(): IntOffset {
  return IntOffset(
    this.x.roundToInt(),
    this.y.roundToInt()
  )
}

internal fun Offset.coerceIn(minX: Float = 0f, maxX: Float, minY: Float = 0f, maxY: Float): Offset {
  return this.copy(
    x = this.x.coerceIn(minX, maxOf(minX, maxX)),
    y = this.y.coerceIn(minY, maxOf(minY, maxY))
  )
}

internal fun Offset.coerceIn(rect: Rect): Offset {
  return this.coerceIn(
    minX = rect.left,
    maxX = rect.right,
    minY = rect.top,
    maxY = rect.bottom
  )
}

@Composable
internal fun <T> rememberPrevious(current: T): T? {
  val previousRef = remember { mutableStateOf<T?>(null) }

  LaunchedEffect(current) {
    previousRef.value = current
  }

  return previousRef.value
}
