package expo.modules.kotlin.activityresult

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultCallback
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult
import androidx.annotation.MainThread
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.providers.CurrentActivityProvider
import expo.modules.kotlin.safeGetParcelable
import expo.modules.kotlin.safeGetParcelableExtra
import expo.modules.kotlin.safeGetSerializable
import java.io.NotSerializableException
import java.io.Serializable
import java.util.Random
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask

private const val TAG = "ActivityResultRegistry"

// Use upper 16 bits for request codes
private const val INITIAL_REQUEST_CODE_VALUE = 0x00010000

/**
 * A registry that stores activity result callbacks ([ActivityResultCallback]) for
 * [AppContextActivityResultCaller.registerForActivityResult] registered calls.
 *
 * This class is created to address the problems of integrating original [androidx.activity.result.ActivityResultRegistry]
 * with ReactNative and our current architecture ([AppContext]).
 * There are two main problems that this class is solving:
 * - react-native-screen prevents us from using [Activity.onSaveInstanceState] / [Activity.onCreate] with `saveInstanceState`, because of https://github.com/software-mansion/react-native-screens/issues/17#issuecomment-424704067
 *   - this might be fixable in react-native-screens itself
 * - ReactNative does not provide any straightforward way to hook into every [Activity] / [Lifecycle] event that the original [androidx.activity.result.ActivityResultRegistry] mechanism depends on
 *   - there's room for further research in this case
 *
 * Ideally we would get rid of this class in favour of the original one, but firstly we need to
 * solve these problems listed above.
 *
 * The implementation is based on [androidx.activity.result.ActivityResultRegistry] coming from  `androidx.activity:activity:1.4.0` and `androidx.activity:activity-ktx:1.4.0`.
 * Main differences are:
 * - it operates on two callbacks instead of one
 *   - fallback callback - the secondary callback that is registered at the very beginning of the registry lifecycle (at the very beginning of the app's lifecycle).
 *                         It is not aware of the context and serves to preserve the results coming from 3rd party Activity when Android kills the launching Activity.
 *                         Additionally there's a supporting field that is serialized and deserialized that might hold some additional info about the result (like further instructions what to do about the result)
 *   - main callback - regular callback that allows single path execution of the asynchronous 3rd party Activity calls
 * - it preserves the state across [Activity] recreation in different way - we use [android.content.SharedPreferences]
 * - it is adjusted to work with [AppContext] and the lifecycle events ReactNative provides.
 *
 * @see [androidx.activity.result.ActivityResultRegistry] for more information.
 */
class AppContextActivityResultRegistry(
  private val currentActivityProvider: CurrentActivityProvider
) {
  private val random = Random()
  private val hosts = mutableMapOf<String, HostState>()
  private var currentHost = HostState()

  private val activity: AppCompatActivity
    get() = requireNotNull(currentActivityProvider.currentActivity as? AppCompatActivity) { "Current Activity is not available at the moment" }

  /**
   * This method body is adapted mainly from [ComponentActivity.mActivityResultRegistry]
   *
   * @see [androidx.activity.result.ActivityResultRegistry.onLaunch]
   */
  @MainThread
  fun <I : Serializable, O> onLaunch(
    requestCode: Int,
    contract: AppContextActivityResultContract<I, O>,
    @SuppressLint("UnknownNullness") input: I
  ) {
    // Start activity path
    val intent = contract.createIntent(activity, input)
    var optionsBundle: Bundle? = null

    if (intent.hasExtra(StartActivityForResult.EXTRA_ACTIVITY_OPTIONS_BUNDLE)) {
      optionsBundle = intent.getBundleExtra(StartActivityForResult.EXTRA_ACTIVITY_OPTIONS_BUNDLE)
      intent.removeExtra(StartActivityForResult.EXTRA_ACTIVITY_OPTIONS_BUNDLE)
    }
    when (intent.action) {
      RequestMultiplePermissions.ACTION_REQUEST_PERMISSIONS -> {
        // requestPermissions path
        val permissions = intent
          .getStringArrayExtra(RequestMultiplePermissions.EXTRA_PERMISSIONS)
          ?: arrayOfNulls(0)
        ActivityCompat.requestPermissions(activity, permissions, requestCode)
      }

      StartIntentSenderForResult.ACTION_INTENT_SENDER_REQUEST -> {
        val request = intent.safeGetParcelableExtra<IntentSenderRequest>(StartIntentSenderForResult.EXTRA_INTENT_SENDER_REQUEST)!!
        try {
          // startIntentSenderForResult path
          ActivityCompat.startIntentSenderForResult(
            activity,
            request.intentSender,
            requestCode,
            request.fillInIntent,
            request.flagsMask,
            request.flagsValues,
            0,
            optionsBundle
          )
        } catch (e: IntentSender.SendIntentException) {
          Handler(Looper.getMainLooper()).post {
            dispatchResult(
              requestCode,
              Activity.RESULT_CANCELED,
              Intent().setAction(StartIntentSenderForResult.ACTION_INTENT_SENDER_REQUEST)
                .putExtra(StartIntentSenderForResult.EXTRA_SEND_INTENT_EXCEPTION, e)
            )
          }
        }
      }

      else -> {
        // startActivityForResult path
        val launchActivity = activity
        ActivityCompat.startActivityForResult(launchActivity, intent, requestCode, optionsBundle)
      }
    }
  }

  /**
   * This method should be called every time the Activity is created
   *
   * @param fallbackCallback callback for results whose original launch callback is no longer
   * available. Regular results use the callback from [AppContextActivityResultLauncher.launch].
   *
   * @see [androidx.activity.result.ActivityResultRegistry.register]
   */
  @MainThread
  fun <I : Serializable, O> register(
    key: String,
    lifecycleOwner: LifecycleOwner,
    contract: AppContextActivityResultContract<I, O>,
    fallbackCallback: AppContextActivityResultFallbackCallback<I, O>
  ): AppContextActivityResultLauncher<I, O> {
    val host = currentHost
    val lifecycle = lifecycleOwner.lifecycle
    val previousContainer = host.lifecycleContainers[key]
    if (previousContainer != null && previousContainer.lifecycle !== lifecycle) {
      unregister(host, key)
    } else {
      previousContainer?.clearObservers()
    }

    host.registrations[key] = CallbacksAndContract(fallbackCallback, contract)

    val observer = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_START -> {
          for ((requestCode, launch) in host.launches.filterValues { it.key == key && it.pendingResult != null }) {
            if (host.launches[requestCode] === launch) {
              deliverResult(host, requestCode, launch, checkNotNull(launch.pendingResult))
            }
          }
        }

        Lifecycle.Event.ON_DESTROY -> {
          unregister(host, key)
          pruneHost(host)
        }

        else -> Unit
      }
    }

    val lifecycleContainer = LifecycleContainer(lifecycle)
    host.lifecycleContainers[key] = lifecycleContainer
    lifecycleContainer.addObserver(observer)

    return object : AppContextActivityResultLauncher<I, O>() {
      override fun launch(input: I, callback: ActivityResultCallback<O>) {
        runOnMainThread {
          val liveActivity = activity
          restoreInstanceState(liveActivity)
          val launchHost = currentHost
          if (launchHost.lifecycleContainers[key]?.lifecycle !== liveActivity.lifecycle) {
            register(key, liveActivity, contract, fallbackCallback)
          }
          val requestCode = generateRandomNumber(launchHost)
          val launch = Launch(key, contract.javaClass.name, input, System.currentTimeMillis() + EXPIRATION_TIME, callback)
          launchHost.launches[requestCode] = launch

          try {
            persistLaunch(launchHost, requestCode, launch)
            if (launch.persisted) {
              launch.liveRequest = checkNotNull(launchHost.store).trackLiveRequest(requestCode)
            }
            onLaunch(requestCode, contract, input)
          } catch (e: Exception) {
            clearLaunch(launchHost, requestCode)
            throw e
          }
        }
      }

      override val contract = contract
    }
  }

  /**
   * Launchers can be called from module background dispatchers. Keep launch, registration,
   * and result delivery on the same thread as the Activity lifecycle.
   */
  private fun runOnMainThread(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      block()
      return
    }
    val task = FutureTask<Unit> { block() }
    check(Handler(Looper.getMainLooper()).post(task))
    try {
      task.get()
    } catch (e: ExecutionException) {
      throw e.cause ?: e
    }
  }

  private fun persistLaunch(host: HostState, requestCode: Int, launch: Launch) {
    val state = Bundle().apply {
      putString("key", launch.key)
      putString("contractClassName", launch.contractClassName)
      putSerializable("input", launch.input)
      putParcelable("result", launch.pendingResult)
    }
    launch.persisted = try {
      check(checkNotNull(host.store).persist(requestCode, launch.expiresAt, state)) { "Could not save activity result launch" }
      true
    } catch (e: RuntimeException) {
      if (launch.pendingResult != null || generateSequence<Throwable>(e) { it.cause }.any { it is NotSerializableException }) {
        // Some inputs contain non-serializable fields, and some result Intents cannot be marshalled.
        // Keep those requests available in this process and retain any saved launch.
        Log.w(TAG, "Could not serialize activity result state")
        launch.persisted
      } else {
        throw e
      }
    }
  }

  private fun clearLaunch(host: HostState, requestCode: Int): Boolean {
    host.launches.remove(requestCode)?.liveRequest?.let { host.store?.stopTracking(it) }
    return host.store?.consume(requestCode) == true
  }

  private fun discardRecovery(host: HostState, requestCode: Int) {
    host.launches.remove(requestCode)
    host.store?.discardRecovery(requestCode)
  }

  @Deprecated("Activity result state is saved when launching an Activity")
  @Suppress("UNUSED_PARAMETER")
  fun persistInstanceState(context: Context) = Unit

  /**
   * Possibly restore saved results from before the registry was destroyed.
   */
  @MainThread
  fun restoreInstanceState(context: Context) {
    val hostActivity = context as? Activity ?: currentActivityProvider.currentActivity ?: return
    val hostKey = hostActivity.activityResultHost()
    if (currentHost.store?.host == hostKey) {
      return
    }
    val previousHost = currentHost
    val host = hosts.getOrPut(hostKey) {
      val newHost = previousHost.takeIf { it.store == null } ?: HostState()
      val store = ActivityResultStore(hostActivity)
      newHost.store = store
      restoreLaunches(newHost, store)
      newHost
    }
    currentHost = host
    pruneHost(previousHost)
  }

  private fun pruneHost(host: HostState) {
    if (host === currentHost || host.registrations.isNotEmpty()) {
      return
    }
    val now = System.currentTimeMillis()
    if (host.launches.values.all { it.mainCallback == null && (it.expiresAt <= now || (it.persisted && it.pendingResult == null)) }) {
      host.store?.let { hosts.remove(it.host, host) }
    }
  }

  private fun restoreLaunches(host: HostState, store: ActivityResultStore) {
    for ((requestCode, state) in store.restore()) {
      val launch = try {
        val key = requireNotNull(state.getString("key"))
        val contractClassName = requireNotNull(state.getString("contractClassName"))
        val input = requireNotNull(state.safeGetSerializable<Serializable>("input"))
        Launch(
          key,
          contractClassName,
          input,
          state.getLong(EXPIRE_KEY),
          pendingResult = state.safeGetParcelable<ActivityResult>("result"),
          persisted = true
        )
      } catch (_: RuntimeException) {
        store.discardRecovery(requestCode)
        continue
      }
      host.launches[requestCode] = launch
    }
  }

  /**
   * @see [androidx.activity.result.ActivityResultRegistry.unregister]
   */
  @MainThread
  fun unregister(key: String) = unregister(currentHost, key)

  private fun unregister(host: HostState, key: String) {
    host.registrations.remove(key)
    host.lifecycleContainers.remove(key)?.clearObservers()
    for (launch in host.launches.values) {
      if (launch.key == key) {
        launch.mainCallback = null
        launch.liveRequest?.let { host.store?.stopTracking(it) }
        launch.liveRequest = null
      }
    }
  }

  /**
   * Entry point for informing about data coming from [Activity.onActivityResult].
   *
   * @see [androidx.activity.result.ActivityResultRegistry.dispatchResult]
   */
  @MainThread
  fun dispatchResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
    val host = currentHost
    val launch = host.launches[requestCode]
    if (launch == null) {
      return false
    }
    if (launch.mainCallback == null && launch.expiresAt <= System.currentTimeMillis()) {
      discardRecovery(host, requestCode)
      return false
    }
    if (launch.persisted && host.store?.contains(requestCode) != true) {
      clearLaunch(host, requestCode)
      return false
    }
    if (launch.pendingResult != null) {
      return true
    }
    val result = ActivityResult(resultCode, data)
    val lifecycle = host.lifecycleContainers[launch.key]?.lifecycle
    if (host.registrations.containsKey(launch.key) &&
      (launch.mainCallback != null || lifecycle?.currentState?.isAtLeast(Lifecycle.State.STARTED) == true)
    ) {
      deliverResult(host, requestCode, launch, result)
    } else {
      launch.pendingResult = result
      if (launch.persisted) {
        persistLaunch(host, requestCode, launch)
      }
    }
    return true
  }

  @Suppress("UNCHECKED_CAST")
  private fun deliverResult(host: HostState, requestCode: Int, launch: Launch, activityResult: ActivityResult) {
    if (launch.mainCallback == null && launch.expiresAt <= System.currentTimeMillis()) {
      discardRecovery(host, requestCode)
      return
    }
    val registration = host.registrations[launch.key] ?: return
    if (registration.contract.javaClass.name != launch.contractClassName) {
      if (launch.mainCallback == null) {
        discardRecovery(host, requestCode)
      } else {
        clearLaunch(host, requestCode)
      }
      return
    }
    val callbacksAndContract = registration as CallbacksAndContract<Serializable, Any?>
    val mainCallback = launch.mainCallback as ActivityResultCallback<Any?>?
    // A second registry may already have consumed the restored request.
    val consumed = clearLaunch(host, requestCode)
    if (launch.persisted && !consumed) {
      return
    }
    val result = callbacksAndContract.contract.parseResult(launch.input, activityResult.resultCode, activityResult.data)
    if (mainCallback != null) {
      mainCallback.onActivityResult(result)
    } else {
      callbacksAndContract.fallbackCallback.onActivityResult(launch.input, result)
    }
  }

  private fun generateRandomNumber(host: HostState): Int {
    var number = (random.nextInt(Int.MAX_VALUE - INITIAL_REQUEST_CODE_VALUE + 1) + INITIAL_REQUEST_CODE_VALUE)
    val store = checkNotNull(host.store)
    while (number in host.launches || store.contains(number) || store.isTracked(number)) {
      number = (random.nextInt(Int.MAX_VALUE - INITIAL_REQUEST_CODE_VALUE + 1) + INITIAL_REQUEST_CODE_VALUE)
    }
    return number
  }

  private data class CallbacksAndContract<I : Serializable, O>(
    /**
     * Fallback callback that accepts both output and deserialized input parameters
     */
    val fallbackCallback: AppContextActivityResultFallbackCallback<I, O>,
    val contract: AppContextActivityResultContract<I, O>
  )

  private data class Launch(
    val key: String,
    val contractClassName: String,
    val input: Serializable,
    val expiresAt: Long,
    var mainCallback: ActivityResultCallback<*>? = null,
    var pendingResult: ActivityResult? = null,
    var persisted: Boolean = false,
    var liveRequest: ActivityResultStore.LiveRequest? = null
  )

  private class HostState {
    var store: ActivityResultStore? = null
    val launches = mutableMapOf<Int, Launch>()
    val lifecycleContainers = mutableMapOf<String, LifecycleContainer>()
    val registrations = mutableMapOf<String, CallbacksAndContract<*, *>>()
  }

  class LifecycleContainer internal constructor(val lifecycle: Lifecycle) {
    private val observers: ArrayList<LifecycleEventObserver> = ArrayList()

    fun addObserver(observer: LifecycleEventObserver) {
      observers.add(observer)
      lifecycle.addObserver(observer)
    }

    fun clearObservers() {
      observers.forEach { lifecycle.removeObserver(it) }
      observers.clear()
    }
  }
}
