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
import expo.modules.kotlin.providers.CurrentActivityProvider
import expo.modules.kotlin.safeGetParcelableExtra
import kotlinx.coroutines.CancellableContinuation
import java.io.NotSerializableException
import java.io.Serializable
import java.lang.ref.WeakReference
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask

/** Owns activity contracts and their outstanding launches for one Expo app context. */
class AppContextActivityResultRegistry(
  private val currentActivityProvider: CurrentActivityProvider
) {
  private val registrations = mutableMapOf<String, MutableList<Registration<*, *>>>()
  private val launches = mutableMapOf<Int, Launch>()
  private val handler = Handler(Looper.getMainLooper())
  private var pruned = false
  private var destroyed = false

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
  ) = startActivity(activity, requestCode, contract, input)

  private fun <I : Serializable, O> startActivity(
    activity: AppCompatActivity,
    requestCode: Int,
    contract: AppContextActivityResultContract<I, O>,
    input: I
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
            ActivityResultRequests.receive(
              activity,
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
        ActivityCompat.startActivityForResult(activity, intent, requestCode, optionsBundle)
      }
    }
  }

  /**
   * Registers a fallback for results without a live completion. The fallback follows the supplied
   * lifecycle, while a suspending launch stays with this registry across Activity recreation.
   */
  @MainThread
  fun <I : Serializable, O> register(
    key: String,
    lifecycleOwner: LifecycleOwner,
    contract: AppContextActivityResultContract<I, O>,
    fallbackCallback: AppContextActivityResultFallbackCallback<I, O>
  ): AppContextActivityResultLauncher<I, O> {
    val host = lifecycleOwner as? Activity ?: currentActivityProvider.currentActivity
    val lifecycle = lifecycleOwner.lifecycle
    val existing = registrations[key]?.firstOrNull { it.lifecycle === lifecycle }
    if (existing != null) {
      removeRegistration(key, existing)
    }

    val registration = Registration(host, lifecycle, contract, fallbackCallback)
    val observer = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_START -> {
          registration.activity.get()?.let(ActivityResultRequests::registrationReady)
        }

        Lifecycle.Event.ON_DESTROY -> {
          removeRegistration(key, registration)
        }

        else -> Unit
      }
    }
    registration.observer = observer
    if (lifecycle.currentState != Lifecycle.State.DESTROYED) {
      registrations.getOrPut(key) { mutableListOf() }.add(registration)
      host?.let { ActivityResultRequests.attach(it, this) }
      lifecycle.addObserver(observer)
    }

    return object : AppContextActivityResultLauncher<I, O>() {
      override fun launch(input: I, callback: ActivityResultCallback<O>) {
        runOnMainThread {
          launchRequest(key, lifecycle, contract, input, null) { callback.onActivityResult(it.getOrThrow()) }
        }
      }

      override fun launchSuspending(input: I, continuation: CancellableContinuation<O>) {
        runOnMainThread {
          if (continuation.isActive) {
            launchRequest(key, lifecycle, contract, input, continuation, continuation::resumeWith)
          }
        }
      }

      override val contract = contract
    }
  }

  private fun <I : Serializable, O> launchRequest(
    key: String,
    lifecycle: Lifecycle,
    contract: AppContextActivityResultContract<I, O>,
    input: I,
    continuation: CancellableContinuation<O>?,
    complete: (Result<O>) -> Unit
  ) {
    check(!destroyed) { "Activity result registry was destroyed" }
    val host = activity
    restoreInstanceState(host)
    val callbackLifecycle = if (continuation == null) {
      val registeredLifecycle = registrations[key]?.firstOrNull { it.lifecycle === lifecycle }?.lifecycle
      LifecycleContainer(registeredLifecycle ?: host.lifecycle)
    } else {
      null
    }
    val descriptor = ActivityResultLaunch(
      ActivityResultOrigin(host),
      key,
      contract.javaClass.name,
      input,
      System.currentTimeMillis() + EXPIRATION_TIME
    )
    val store = ActivityResultStore(host)
    val request = ActivityResultRequests.add(host, this, descriptor, store)
    val launch = Launch(
      request,
      descriptor,
      callbackLifecycle,
      continuation,
      { result -> complete(runCatching { contract.parseResult(input, result.resultCode, result.data) }) }
    )
    launches[request.code] = launch
    callbackLifecycle?.let { container ->
      if (container.lifecycle.currentState == Lifecycle.State.DESTROYED) {
        releaseCallback(launch)
      } else {
        container.addObserver(
          LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_DESTROY) {
              releaseCallback(launch)
            }
          }
        )
      }
    }
    continuation?.invokeOnCancellation {
      // Delivery checks continuation liveness as well because this cleanup can be posted from another thread.
      val cancelRequest: () -> Unit = {
        if (request.owner.get() === this) {
          ActivityResultRequests.finish(request)
        }
      }
      if (Looper.myLooper() == Looper.getMainLooper()) {
        cancelRequest()
      } else {
        handler.post { cancelRequest() }
      }
    }
    try {
      if (continuation?.isActive == false) {
        ActivityResultRequests.finish(request)
        return
      }
      try {
        store.save(request.code, descriptor)
      } catch (_: NotSerializableException) {
        Log.w("ActivityResultRegistry", "Activity result input is available only in this process")
      }
      startActivity(host, request.code, contract, input)
    } catch (e: Exception) {
      ActivityResultRequests.finish(request)
      throw e
    }
  }

  private fun runOnMainThread(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      block()
      return
    }
    val task = FutureTask<Unit> { block() }
    check(handler.post(task))
    try {
      task.get()
    } catch (e: ExecutionException) {
      throw e.cause ?: e
    }
  }

  @Deprecated("Activity result state is saved when launching an Activity")
  @Suppress("UNUSED_PARAMETER")
  fun persistInstanceState(context: Context) = Unit

  @MainThread
  fun restoreInstanceState(context: Context) {
    val host = context as? Activity ?: currentActivityProvider.currentActivity ?: return
    if (destroyed) {
      return
    }
    if (!pruned) {
      ActivityResultStore(host).pruneExpired()
      pruned = true
    }
    ActivityResultRequests.attach(host, this)
    ActivityResultRequests.registrationReady(host)
  }

  @MainThread
  fun unregister(key: String) {
    registrations[key]?.toList()?.forEach { removeRegistration(key, it) }
    for (launch in launches.values.toList()) {
      if (launch.descriptor.key == key && launch.callbackLifecycle != null) {
        releaseCallback(launch)
      }
    }
  }

  private fun releaseCallback(launch: Launch) {
    launch.stopObservingCallback()
    launch.complete = null
    ActivityResultRequests.expireIfUnclaimed(launch.request)
  }

  private fun removeRegistration(key: String, registration: Registration<*, *>) {
    registration.lifecycle.removeObserver(registration.observer)
    registrations[key]?.remove(registration)
    if (registrations[key]?.isEmpty() == true) {
      registrations.remove(key)
    }
  }

  @MainThread
  fun dispatchResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
    if (destroyed) {
      return false
    }
    return ActivityResultRequests.receiveWithoutActivity(requestCode, resultCode, data)
  }

  @MainThread
  internal fun dispatchResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?): Boolean =
    !destroyed && ActivityResultRequests.receive(activity, requestCode, resultCode, data, this)

  internal fun hasLiveRecipient(request: ActivityResultRequests.Request): Boolean =
    launches[request.code]?.complete != null

  internal fun forget(request: ActivityResultRequests.Request) {
    launches.remove(request.code)?.stopObservingCallback()
  }

  @Suppress("UNCHECKED_CAST")
  internal fun deliver(request: ActivityResultRequests.Request, activity: Activity, result: ActivityResult) {
    val launch = launches[request.code]
    val complete = launch?.complete
    if (complete != null) {
      if (ActivityResultRequests.finish(request) && launch.continuation?.isActive != false) {
        complete(result)
      }
      return
    }

    val descriptor = request.owner.get()?.launches?.get(request.code)?.descriptor
      ?: request.recoveredLaunch ?: request.store.load(request.code, request.origin)
    if (descriptor == null) {
      ActivityResultRequests.finish(request)
      return
    }
    val registration = registrations[descriptor.key]?.singleOrNull {
      it.activity.get() === activity && it.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    } ?: return
    if (registration.contract.javaClass.name != descriptor.contractClassName) {
      ActivityResultRequests.finish(request)
      return
    }
    if (ActivityResultRequests.finish(request)) {
      val recipient = registration as Registration<Serializable, Any?>
      val output = recipient.contract.parseResult(descriptor.input, result.resultCode, result.data)
      recipient.fallback.onActivityResult(descriptor.input, output)
    }
  }

  internal fun destroy() = runOnMainThread {
    destroyed = true
    for ((key, values) in registrations.toMap()) {
      values.toList().forEach { removeRegistration(key, it) }
    }
    for (launch in launches.values.toList()) {
      launch.stopObservingCallback()
      ActivityResultRequests.releaseOwner(launch.request)
      // If the caller cancelled first, its posted cleanup may not have run yet.
      if (launch.continuation?.cancel() == false) {
        ActivityResultRequests.finish(launch.request)
      }
    }
    launches.clear()
    ActivityResultRequests.detach(this)
  }

  private class Launch(
    val request: ActivityResultRequests.Request,
    val descriptor: ActivityResultLaunch,
    var callbackLifecycle: LifecycleContainer?,
    val continuation: CancellableContinuation<*>?,
    var complete: ((ActivityResult) -> Unit)?
  ) {
    fun stopObservingCallback() {
      callbackLifecycle?.clearObservers()
      callbackLifecycle = null
    }
  }

  private class Registration<I : Serializable, O>(
    activity: Activity?,
    val lifecycle: Lifecycle,
    val contract: AppContextActivityResultContract<I, O>,
    val fallback: AppContextActivityResultFallbackCallback<I, O>
  ) {
    val activity = WeakReference(activity)
    lateinit var observer: LifecycleEventObserver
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
