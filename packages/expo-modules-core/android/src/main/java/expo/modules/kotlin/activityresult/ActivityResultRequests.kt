package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.activity.result.ActivityResult
import androidx.annotation.MainThread
import java.lang.ref.WeakReference
import java.util.Random
import java.util.WeakHashMap

/**
 * Both Android result entry points share this main-thread request index. The owning registry keeps
 * the live input and completion, so an outstanding request here cannot keep its AppContext alive.
 */
@MainThread
internal object ActivityResultRequests {
  class Request(
    val code: Int,
    val origin: ActivityResultOrigin,
    val expiresAt: Long,
    val store: ActivityResultStore,
    activity: Activity,
    owner: AppContextActivityResultRegistry?,
    val recoveredLaunch: ActivityResultLaunch? = null
  ) {
    var activity = WeakReference(activity)
    val owner = WeakReference(owner)
    var result: ActivityResult? = null
    var recipient: WeakReference<AppContextActivityResultRegistry>? = null
    var expiry: Runnable? = null
  }

  private val requests = mutableMapOf<Int, Request>()
  private val activities = WeakHashMap<Activity, WeakHashMap<AppContextActivityResultRegistry, Unit>>()
  private val handler = Handler(Looper.getMainLooper())
  private val random = Random()

  fun add(activity: Activity, owner: AppContextActivityResultRegistry, launch: ActivityResultLaunch, store: ActivityResultStore): Request {
    var code: Int
    do {
      code = random.nextInt(Int.MAX_VALUE - 0x00010000) + 0x00010000
    } while (code in requests || store.contains(code))
    return Request(code, launch.origin, launch.expiresAt, store, activity, owner).also { requests[code] = it }
  }

  fun attach(activity: Activity, registry: AppContextActivityResultRegistry) {
    activities.getOrPut(activity) { WeakHashMap() }[registry] = Unit
  }

  fun detach(registry: AppContextActivityResultRegistry) {
    for (owners in activities.values) {
      owners.remove(registry)
    }
    for (request in requests.values.toList()) {
      if (request.recipient?.get() === registry) {
        request.recipient = null
      }
      // Detaching a registry can leave the receiving Activity with a single eligible registry.
      if (request.result != null && request.owner.get()?.hasLiveRecipient(request) != true) {
        try {
          deliver(request)
        } catch (e: Exception) {
          Log.e("ActivityResultRequests", "Failed to deliver a buffered activity result during registry teardown", e)
        }
      }
    }
  }

  fun releaseOwner(request: Request) {
    request.owner.clear()
    expireIfUnclaimed(request)
  }

  fun receive(activity: Activity, code: Int, resultCode: Int, data: Intent?, forwardingRegistry: AppContextActivityResultRegistry? = null): Boolean {
    val origin = ActivityResultOrigin(activity)
    val request = requests[code] ?: recover(activity, origin, code) ?: return false
    if (request.origin != origin) {
      return false
    }
    val previousActivity = request.activity.get()
    // Only an actual return can bind a replacement Activity. Once received, the result keeps that Activity.
    if (previousActivity !== activity && (request.result != null || previousActivity?.isDestroyed == false)) {
      return false
    }
    if (request.result == null) {
      request.activity = WeakReference(activity)
      request.result = ActivityResult(resultCode, data)
    }
    if (forwardingRegistry != null && request.recipient?.get() == null && request.owner.get()?.hasLiveRecipient(request) != true) {
      request.recipient = WeakReference(forwardingRegistry)
    }
    deliver(request)
    return true
  }

  fun receiveWithoutActivity(
    code: Int,
    resultCode: Int,
    data: Intent?,
    registry: AppContextActivityResultRegistry,
    currentActivity: () -> Activity?
  ): Boolean {
    val request = requests[code]
    val activity = if (request == null) {
      val foreground = currentActivity()?.takeUnless { it.isDestroyed } ?: return false
      val origin = ActivityResultOrigin(foreground)
      // The descriptor can distinguish tasks and components, but only Android identifies the instance.
      if (activities.keys.any { it !== foreground && !it.isDestroyed && ActivityResultOrigin(it) == origin }) {
        return false
      }
      foreground
    } else {
      val boundActivity = request.activity.get()
      if (request.result != null || boundActivity?.isDestroyed == false) {
        boundActivity
      } else {
        activities.entries.filter { (candidate, owners) ->
          !candidate.isDestroyed && ActivityResultOrigin(candidate) == request.origin && owners.containsKey(registry)
        }.singleOrNull()?.key
      }
    } ?: return false
    val forwardingRegistry = registry.takeIf { activities[activity]?.containsKey(it) == true }
    return receive(activity, code, resultCode, data, forwardingRegistry)
  }

  fun registrationReady(activity: Activity) {
    for (request in requests.values.toList()) {
      if (request.activity.get() === activity && request.result != null) {
        deliver(request)
      }
    }
  }

  private fun recover(activity: Activity, origin: ActivityResultOrigin, code: Int): Request? {
    val store = ActivityResultStore(activity)
    val launch = store.load(code, origin) ?: return null
    return Request(code, origin, launch.expiresAt, store, activity, null, launch).also { requests[code] = it }
  }

  private fun deliver(request: Request) {
    if (requests[request.code] !== request) {
      return
    }
    val result = request.result ?: return
    val liveOwner = request.owner.get()?.takeIf { it.hasLiveRecipient(request) }
    if (liveOwner == null) {
      if (request.expiresAt <= System.currentTimeMillis()) {
        finish(request)
        return
      }
      expireIfUnclaimed(request)
    }
    val activity = request.activity.get() ?: return
    val registeredOwner = activities[activity]?.keys?.singleOrNull()
    val target = liveOwner ?: request.recipient?.get() ?: registeredOwner ?: return
    target.deliver(request, activity, result)
  }

  fun expireIfUnclaimed(request: Request) {
    if (request.expiry != null || requests[request.code] !== request) {
      return
    }
    val delay = (request.expiresAt - System.currentTimeMillis()).coerceIn(0, EXPIRATION_TIME)
    val expiry = Runnable { finish(request) }
    request.expiry = expiry
    handler.postDelayed(expiry, delay)
  }

  fun finish(request: Request): Boolean {
    if (requests[request.code] !== request) {
      return false
    }
    requests.remove(request.code)
    request.expiry?.let { handler.removeCallbacks(it) }
    request.owner.get()?.forget(request)
    request.store.remove(request.code)
    return true
  }
}
