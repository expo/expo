package expo.modules.updates.procedures

import android.app.Activity
import android.app.Application
import androidx.test.core.app.ApplicationProvider
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.LifecycleState
import expo.modules.updates.LastResumedActivity
import expo.modules.updates.launcher.DatabaseLauncher
import expo.modules.updates.reloadscreen.ReloadScreenManager
import io.mockk.Runs
import io.mockk.coEvery
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.mockkConstructor
import io.mockk.unmockkConstructor
import io.mockk.verifyOrder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(application = RelaunchProcedureTest.TestApplication::class)
class RelaunchProcedureTest {
  class TestApplication : Application(), ReactApplication {
    override val reactHost: ReactHost
      get() = host
  }

  companion object {
    lateinit var host: ReactHost
  }

  @Before
  fun setup() {
    mockkConstructor(DatabaseLauncher::class)
    coEvery { anyConstructed<DatabaseLauncher>().launch(any()) } just Runs
  }

  @After
  fun teardown() {
    unmockkConstructor(DatabaseLauncher::class)
    Dispatchers.resetMain()
  }

  @Test
  fun `relaunch after a fatal JS error shows the reload screen and resumes the Activity`() = runTest {
    Dispatchers.setMain(UnconfinedTestDispatcher(testScheduler))
    val activity = mockk<Activity>(relaxed = true)
    val reactContext = mockk<ReactContext>(relaxed = true)
    every { reactContext.currentActivity } returns activity
    val lastResumedActivity = LastResumedActivity().apply { track(reactContext) }
    val reloadScreenManager = mockk<ReloadScreenManager>(relaxed = true)

    // ReactHostImpl.destroy() clears the context and the Activity.
    every { reactContext.currentActivity } returns null
    host = mockk(relaxed = true)
    every { host.currentReactContext } returns null
    every { host.lifecycleState } returns LifecycleState.BEFORE_CREATE

    RelaunchProcedure(
      ApplicationProvider.getApplicationContext(),
      lastResumedActivity,
      updatesConfiguration = mockk(relaxed = true),
      logger = mockk(relaxed = true),
      database = mockk(relaxed = true),
      updatesDirectory = mockk(relaxed = true),
      fileDownloader = mockk(relaxed = true),
      selectionPolicy = mockk(relaxed = true),
      getCurrentLauncher = { mockk() },
      setCurrentLauncher = {},
      shouldRunReaper = false,
      reloadScreenManager = reloadScreenManager,
      callback = mockk(relaxed = true),
      procedureScope = this
    ).run(mockk(relaxed = true))
    advanceUntilIdle()

    verifyOrder {
      reloadScreenManager.show(activity)
      host.onHostResume(activity)
      host.reload(any())
    }
  }
}
