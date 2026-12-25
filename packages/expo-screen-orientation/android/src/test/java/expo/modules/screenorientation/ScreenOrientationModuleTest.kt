package expo.modules.screenorientation

import android.app.Activity
import android.content.pm.ActivityInfo
import expo.modules.kotlin.exception.CodedException
import expo.modules.screenorientation.enums.OrientationLock
import expo.modules.test.core.legacy.ModuleMock
import expo.modules.test.core.legacy.ModuleMockHolder
import io.mockk.every
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner

private interface ScreenOrientationModuleTestInterface {
  @Throws(CodedException::class)
  fun lockAsync(orientationLock: Int)
}

internal class TestActivity : Activity() {
  var isRestarting = false

  override fun isChangingConfigurations() = isRestarting
}

@RunWith(RobolectricTestRunner::class)
internal class ScreenOrientationModuleTest {
  @Test
  fun `applies the last request made during an activity restart to the new activity`() = withScreenOrientationMock {
    destroyActivity(isRestarting = true)
    module.lockAsync(OrientationLock.Unspecified.value)
    module.lockAsync(OrientationLock.Landscape.value)

    val restarted = resumeActivity()
    assertEquals(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE, restarted.requestedOrientation)
  }

  @Test
  fun `applies a request once`() = withScreenOrientationMock {
    destroyActivity(isRestarting = true)
    module.lockAsync(OrientationLock.Landscape.value)
    val restarted = resumeActivity()
    module.lockAsync(OrientationLock.Portrait.value)

    moduleSpy.onHostResume()
    assertEquals(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, restarted.requestedOrientation)
  }

  @Test
  fun `rejects a request after the activity is finished`() = withScreenOrientationMock {
    destroyActivity(isRestarting = false)
    assertThrows(CodedException::class.java) {
      module.lockAsync(OrientationLock.Landscape.value)
    }

    val reopened = resumeActivity()
    assertEquals(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED, reopened.requestedOrientation)
  }

  private fun ModuleMockHolder<*, ScreenOrientationModule>.destroyActivity(isRestarting: Boolean) {
    val activity = resumeActivity()
    activity.isRestarting = isRestarting
    moduleSpy.onHostDestroy()
    every { appContext.currentActivity } returns null
  }

  private fun ModuleMockHolder<*, ScreenOrientationModule>.resumeActivity(): TestActivity {
    val activity = Robolectric.buildActivity(TestActivity::class.java).create().get()
    every { appContext.currentActivity } returns activity
    moduleSpy.onHostResume()
    return activity
  }

  private inline fun withScreenOrientationMock(
    block: ModuleMockHolder<ScreenOrientationModuleTestInterface, ScreenOrientationModule>.() -> Unit
  ) = ModuleMock.createMock(
    ScreenOrientationModuleTestInterface::class,
    ScreenOrientationModule(),
    autoOnCreate = false,
    block = block
  )
}
