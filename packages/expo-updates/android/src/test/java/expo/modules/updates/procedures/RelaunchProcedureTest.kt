package expo.modules.updates.procedures

import android.app.Activity
import android.content.Context
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.common.LifecycleState
import expo.modules.updates.IUpdatesController
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.UpdatesController
import expo.modules.updates.db.UpdatesDatabase
import expo.modules.updates.launcher.Launcher
import expo.modules.updates.loader.FileDownloader
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.selectionpolicy.SelectionPolicyFactory
import expo.modules.updates.statemachine.UpdatesStateEvent
import expo.modules.updates.statemachine.UpdatesStateValue
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.lang.ref.WeakReference

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class RelaunchProcedureTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private val baseContext: Context = ApplicationProvider.getApplicationContext()
  private lateinit var database: UpdatesDatabase
  private lateinit var logger: UpdatesLogger
  private var previousControllerInstance: IUpdatesController? = null
  private var didOverrideControllerInstance = false

  private val config = UpdatesConfiguration(
    null,
    mapOf<String, Any>(
      UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY to Uri.parse("https://u.expo.dev/00000000-0000-0000-0000-000000000000"),
      UpdatesConfiguration.UPDATES_CONFIGURATION_RUNTIME_VERSION_KEY to "1",
      UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY to false
    )
  )

  @Before
  fun setup() {
    database = Room.inMemoryDatabaseBuilder(baseContext, UpdatesDatabase::class.java)
      .allowMainThreadQueries()
      .build()
    logger = UpdatesLogger(temporaryFolder.newFolder())
  }

  @After
  fun teardown() {
    Dispatchers.resetMain()
    if (didOverrideControllerInstance) {
      setControllerInstance(previousControllerInstance)
      didOverrideControllerInstance = false
    }
    database.close()
  }

  private fun setControllerInstance(instance: IUpdatesController?) {
    val field = UpdatesController::class.java.getDeclaredField("singletonInstance")
    field.isAccessible = true
    field.set(UpdatesController, instance)
  }

  private fun mockControllerWithNullReactHost() {
    val field = UpdatesController::class.java.getDeclaredField("singletonInstance")
    field.isAccessible = true
    previousControllerInstance = field.get(UpdatesController) as IUpdatesController?
    didOverrideControllerInstance = true
    val controller = mockk<IUpdatesController>(relaxed = true)
    every { controller.reactHost } returns WeakReference(null)
    field.set(UpdatesController, controller)
  }

  private fun contextWithReactHost(reactHost: ReactHost): Context {
    val app = mockk<android.app.Application>(moreInterfaces = arrayOf(ReactApplication::class), relaxed = true)
    every { (app as ReactApplication).reactHost } returns reactHost
    val ctx = mockk<Context>(relaxed = true)
    every { ctx.applicationContext } returns app
    return ctx
  }

  @Test
  fun `RelaunchProcedure completes procedure when reactHost is null`() = runTest {
    mockControllerWithNullReactHost()

    var failed = false
    var completed = false
    val procedureContext = object : StateMachineProcedure.ProcedureContext {
      override fun processStateEvent(event: UpdatesStateEvent) = Unit

      @Deprecated("Avoid needing to access current state to know how to transition to next state")
      override fun getCurrentState() = UpdatesStateValue.Idle
      override fun resetStateAfterRestart() = Unit
      override fun onComplete() {
        completed = true
      }
    }

    val procedure = RelaunchProcedure(
      baseContext,
      null,
      config,
      logger,
      database,
      temporaryFolder.newFolder(),
      mockk(relaxed = true),
      SelectionPolicyFactory.createFilterAwarePolicy(config.getRuntimeVersion(), config),
      { mockk(relaxed = true) },
      {},
      false,
      null,
      object : Launcher.LauncherCallback {
        override fun onFailure(e: Exception) {
          failed = true
        }

        override fun onSuccess() = Unit
      },
      this
    )

    procedure.run(procedureContext)

    Assert.assertTrue("Expected failure callback", failed)
    Assert.assertTrue("Expected procedureContext.onComplete() to be called", completed)
  }

  @Test
  fun `RecreateReactContextProcedure completes procedure when reactHost is null`() = runTest {
    mockControllerWithNullReactHost()

    var failed = false
    var completed = false
    val procedureContext = object : StateMachineProcedure.ProcedureContext {
      override fun processStateEvent(event: UpdatesStateEvent) = Unit

      @Deprecated("Avoid needing to access current state to know how to transition to next state")
      override fun getCurrentState() = UpdatesStateValue.Idle
      override fun resetStateAfterRestart() = Unit
      override fun onComplete() {
        completed = true
      }
    }

    val procedure = RecreateReactContextProcedure(
      baseContext,
      null,
      object : Launcher.LauncherCallback {
        override fun onFailure(e: Exception) {
          failed = true
        }

        override fun onSuccess() = Unit
      }
    )

    procedure.run(procedureContext)

    Assert.assertTrue("Expected failure callback", failed)
    Assert.assertTrue("Expected procedureContext.onComplete() to be called", completed)
  }

  @Test
  fun `RelaunchProcedure does not emit Restart when launch fails`() = runTest {
    val reactHost = mockk<ReactHost>(relaxed = true)
    val events = mutableListOf<UpdatesStateEvent>()
    var failed = false
    var completed = false

    val procedureContext = object : StateMachineProcedure.ProcedureContext {
      override fun processStateEvent(event: UpdatesStateEvent) {
        events.add(event)
      }

      @Deprecated("Avoid needing to access current state to know how to transition to next state")
      override fun getCurrentState() = UpdatesStateValue.Idle
      override fun resetStateAfterRestart() = Unit
      override fun onComplete() {
        completed = true
      }
    }

    val procedure = RelaunchProcedure(
      contextWithReactHost(reactHost),
      null,
      config,
      logger,
      database,
      temporaryFolder.newFolder(),
      mockk<FileDownloader>(relaxed = true),
      SelectionPolicyFactory.createFilterAwarePolicy(config.getRuntimeVersion(), config),
      { mockk(relaxed = true) },
      {},
      false,
      null,
      object : Launcher.LauncherCallback {
        override fun onFailure(e: Exception) {
          failed = true
        }

        override fun onSuccess() = Unit
      },
      this
    )

    procedure.run(procedureContext)

    Assert.assertTrue("Expected launch failure callback", failed)
    Assert.assertTrue("Expected procedureContext.onComplete() to be called", completed)
    Assert.assertTrue("Expected no state events on failed launch, got: $events", events.isEmpty())
  }

  @Test
  fun `RecreateReactContextProcedure restarts on Main before resetting state and skips finishing activity`() = runTest {
    val mainDispatcher = StandardTestDispatcher(testScheduler)
    Dispatchers.setMain(mainDispatcher)

    val callOrder = mutableListOf<String>()
    val reactHost = mockk<ReactHost>(relaxed = true)
    every { reactHost.lifecycleState } returns LifecycleState.BEFORE_RESUME
    every { reactHost.reload(any()) } answers {
      callOrder.add("reload")
      mockk(relaxed = true)
    }

    val finishingActivity = mockk<Activity>(relaxed = true)
    every { finishingActivity.isFinishing } returns true
    every { finishingActivity.isDestroyed } returns false

    val procedureContext = object : StateMachineProcedure.ProcedureContext {
      override fun processStateEvent(event: UpdatesStateEvent) {
        callOrder.add("event:${event.type.type}")
      }

      @Deprecated("Avoid needing to access current state to know how to transition to next state")
      override fun getCurrentState() = UpdatesStateValue.Idle
      override fun resetStateAfterRestart() {
        callOrder.add("reset")
      }

      override fun onComplete() {
        callOrder.add("complete")
      }
    }

    val procedure = RecreateReactContextProcedure(
      contextWithReactHost(reactHost),
      WeakReference(finishingActivity),
      object : Launcher.LauncherCallback {
        override fun onFailure(e: Exception) = Unit
        override fun onSuccess() {
          callOrder.add("success")
        }
      }
    )

    procedure.run(procedureContext)

    Assert.assertEquals(
      listOf("event:restart", "success", "reload", "reset", "complete"),
      callOrder
    )
    verify(exactly = 0) { reactHost.onHostResume(any()) }
  }

  @Test
  fun `RecreateReactContextProcedure resets state and completes when restart throws`() = runTest {
    val mainDispatcher = StandardTestDispatcher(testScheduler)
    Dispatchers.setMain(mainDispatcher)

    val reactHost = mockk<ReactHost>(relaxed = true)
    every { reactHost.lifecycleState } returns LifecycleState.RESUMED
    every { reactHost.reload(any()) } throws RuntimeException("reload failed")

    var didReset = false
    var didComplete = false
    val procedureContext = object : StateMachineProcedure.ProcedureContext {
      override fun processStateEvent(event: UpdatesStateEvent) = Unit

      @Deprecated("Avoid needing to access current state to know how to transition to next state")
      override fun getCurrentState() = UpdatesStateValue.Idle
      override fun resetStateAfterRestart() {
        didReset = true
      }

      override fun onComplete() {
        didComplete = true
      }
    }

    val procedure = RecreateReactContextProcedure(
      contextWithReactHost(reactHost),
      null,
      object : Launcher.LauncherCallback {
        override fun onFailure(e: Exception) = Unit
        override fun onSuccess() = Unit
      }
    )

    procedure.run(procedureContext)

    Assert.assertTrue("Expected resetStateAfterRestart() to be called", didReset)
    Assert.assertTrue("Expected onComplete() to be called", didComplete)
  }
}
