package expo.modules.devmenu.fab

import androidx.compose.ui.geometry.Offset
import com.google.common.truth.Truth.assertThat
import org.junit.Test

internal class FabUtilsTest {
  @Test
  fun `calculateTargetPosition snaps symmetrically around horizontal bounds midpoint`() {
    val bounds = Offset(x = 900f, y = 1800f)
    val zeroVelocity = ExpoVelocityTracker.PointF(0f, 0f)

    // Just left of horizontal midpoint (450f) should snap to left edge (0f),
    // not be biased right by totalFabWidth / 2.
    val leftOfCenter = calculateTargetPosition(
      currentPosition = Offset(x = 440f, y = 500f),
      velocity = zeroVelocity,
      bounds = bounds,
      totalFabWidth = 200f
    )
    assertThat(leftOfCenter.x).isEqualTo(0f)

    val rightOfCenter = calculateTargetPosition(
      currentPosition = Offset(x = 460f, y = 500f),
      velocity = zeroVelocity,
      bounds = bounds,
      totalFabWidth = 200f
    )
    assertThat(rightOfCenter.x).isEqualTo(bounds.x)
  }

  @Test
  fun `scaleOffsetForBoundsChange avoids NaN when previous bounds are zero`() {
    val scaled = scaleOffsetForBoundsChange(
      oldOffset = Offset(x = 100f, y = 200f),
      previousBounds = Offset(x = 0f, y = 0f),
      newBounds = Offset(x = 900f, y = 1800f)
    )

    assertThat(scaled.x.isNaN()).isFalse()
    assertThat(scaled.y.isNaN()).isFalse()
    assertThat(scaled).isEqualTo(Offset(x = 100f, y = 200f))
  }

  @Test
  fun `scaleOffsetForBoundsChange scales proportionally across rotation`() {
    val scaled = scaleOffsetForBoundsChange(
      oldOffset = Offset(x = 900f, y = 900f),
      previousBounds = Offset(x = 900f, y = 1800f),
      newBounds = Offset(x = 1800f, y = 900f)
    )

    assertThat(scaled).isEqualTo(Offset(x = 1800f, y = 450f))
  }
}
