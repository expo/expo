package expo.modules.updates

import android.app.Activity
import android.app.Application
import androidx.test.core.app.ApplicationProvider
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.LifecycleState
import io.mockk.Runs
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(application = DisabledUpdatesControllerTest.TestApplication::class)
class DisabledUpdatesControllerTest {
  class TestApplication : Application(), ReactApplication {
    override val reactHost: ReactHost
      get() = host
  }

  companion object {
    lateinit var host: ReactHost
  }

  @After
  fun teardown() {
    Dispatchers.resetMain()
  }

  @Test
  fun `reload resumes the Activity that opened after the React instance was created`() = runTest {
    Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
    var openActivity: Activity? = null
    val reactContext = mockk<ReactContext>(relaxed = true)
    val lifecycleListener = slot<LifecycleEventListener>()
    every { reactContext.addLifecycleEventListener(capture(lifecycleListener)) } just Runs
    every { reactContext.currentActivity } answers { openActivity }
    host = mockk(relaxed = true)
    every { host.lifecycleState } returns LifecycleState.BEFORE_RESUME
    every { host.currentReactContext } returns reactContext
    val controller = DisabledUpdatesController(ApplicationProvider.getApplicationContext(), null)

    controller.onDidCreateReactInstance(reactContext)
    val activity = mockk<Activity>(relaxed = true)
    openActivity = activity
    lifecycleListener.captured.onHostResume()
    controller.relaunchReactApplicationForModule()

    verify(timeout = 5000) { host.onHostResume(activity) }
  }

  @Test
  fun `reload resumes the open Activity after the host is destroyed`() = runTest {
    Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
    val activity = mockk<Activity>(relaxed = true)
    val reactContext = mockk<ReactContext>(relaxed = true)
    every { reactContext.currentActivity } returns activity
    host = mockk(relaxed = true)
    every { host.lifecycleState } returns LifecycleState.BEFORE_CREATE
    every { host.currentReactContext } returns null
    val controller = DisabledUpdatesController(ApplicationProvider.getApplicationContext(), null)

    controller.onDidCreateReactInstance(reactContext)
    every { reactContext.currentActivity } returns null
    controller.relaunchReactApplicationForModule()

    verify(timeout = 5000) { host.onHostResume(activity) }
  }
}
