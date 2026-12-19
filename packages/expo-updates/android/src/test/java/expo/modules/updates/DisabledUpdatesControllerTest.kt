package expo.modules.updates

import android.app.Activity
import android.app.Application
import androidx.test.core.app.ApplicationProvider
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.LifecycleState
import io.mockk.every
import io.mockk.mockk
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
    val reactContext = mockk<ReactContext>()
    every { reactContext.currentActivity } answers { openActivity }
    host = mockk(relaxed = true)
    every { host.lifecycleState } returns LifecycleState.BEFORE_RESUME
    every { host.currentReactContext } returns reactContext
    val controller = DisabledUpdatesController(ApplicationProvider.getApplicationContext(), null)

    controller.onDidCreateReactInstance(reactContext)
    val activity = mockk<Activity>()
    openActivity = activity
    controller.relaunchReactApplicationForModule()

    verify(timeout = 5000) { host.onHostResume(activity) }
  }
}
