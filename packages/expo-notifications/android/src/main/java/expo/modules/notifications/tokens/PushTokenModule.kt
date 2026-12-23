package expo.modules.notifications.tokens

import android.content.Context
import android.content.pm.PackageManager
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.installations.FirebaseInstallations
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.addRegistrationListener
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.addTokenListener
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.getFcmRegistrationGeneration
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.invalidateRegistration
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.notifyRegistrationListeners
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.removeRegistrationListener
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate.Companion.removeTokenListener

private const val NEW_TOKEN_EVENT_NAME = "onDevicePushToken"
private const val FCM_REGISTERED_EVENT_NAME = "onFcmRegistered"
private const val NEW_TOKEN_EVENT_TOKEN_KEY = "devicePushToken"
private const val REGISTRATION_FAIL_CODE = "E_REGISTRATION_FAILED"
private const val UNREGISTER_FOR_NOTIFICATIONS_FAIL_CODE = "E_UNREGISTER_FOR_NOTIFICATIONS_FAILED"

class PushTokenModule : Module() {
  private val tokenListener: (String) -> Unit = { sendToken(NEW_TOKEN_EVENT_NAME, it) }
  private val registrationListener: (String) -> Unit = { sendToken(FCM_REGISTERED_EVENT_NAME, it) }
  private val context: Context by lazy {
    appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
  }
  private val isFcmInstallationIdEnabled by lazy {
    val appInfo = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    appInfo.metaData?.getBoolean("firebase_messaging_installation_id_enabled") == true
  }

  private fun sendToken(event: String, token: String) {
    runCatching {
      // The service can deliver a callback while React is tearing down.
      sendEvent(
        event,
        mapOf(
          NEW_TOKEN_EVENT_TOKEN_KEY to token
        )
      )
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ExpoPushTokenManager")

    Constant("isFcmInstallationIdEnabled") { isFcmInstallationIdEnabled }
    Property("fcmRegistrationGeneration") { getFcmRegistrationGeneration(context) }
    Events(NEW_TOKEN_EVENT_NAME, FCM_REGISTERED_EVENT_NAME)

    OnCreate {
      addTokenListener(tokenListener)
    }

    OnStartObserving(FCM_REGISTERED_EVENT_NAME) {
      addRegistrationListener(registrationListener)
    }

    OnStopObserving(FCM_REGISTERED_EVENT_NAME) {
      removeRegistrationListener(registrationListener)
    }

    OnDestroy {
      removeTokenListener(tokenListener)
      removeRegistrationListener(registrationListener)
    }

    AsyncFunction("getDevicePushTokenAsync") { promise: Promise ->
      if (isFcmInstallationIdEnabled) {
        promise.reject(
          REGISTRATION_FAIL_CODE,
          "This Android build uses Firebase installation IDs. Load a matching expo-notifications JavaScript bundle or rebuild with useFcmInstallationId disabled.",
          null
        )
        return@AsyncFunction
      }
      val instance = getFirebaseMessagingInstance(promise) ?: return@AsyncFunction
      instance.token
        .addOnCompleteListener { task ->
          if (!task.isSuccessful) {
            val exception = task.exception
            promise.reject(REGISTRATION_FAIL_CODE, "Fetching the token failed: ${exception?.message ?: "unknown"}", exception)
            return@addOnCompleteListener
          }
          val token = task.result ?: run {
            promise.reject(REGISTRATION_FAIL_CODE, "Fetching the token failed. Invalid token.", null)
            return@addOnCompleteListener
          }

          promise.resolve(token)
          tokenListener(token)
        }
    }

    AsyncFunction("getFcmInstallationIdAsync") { promise: Promise ->
      val applicationContext = context
      val messaging = getFirebaseMessagingInstance(promise) ?: return@AsyncFunction
      registerInstallation(messaging, FirebaseInstallations.getInstance(), retryOnRotation = true)
        .addOnCompleteListener { task ->
          if (!task.isSuccessful) {
            val cause = task.exception
            promise.reject(
              REGISTRATION_FAIL_CODE,
              "FCM registration failed. Check your Firebase configuration and network connection, then retry. ${cause?.message.orEmpty()}",
              cause
            )
            return@addOnCompleteListener
          }
          val installationId = task.result
          promise.resolve(installationId)
          notifyRegistrationListeners(applicationContext, installationId)
        }
    }

    AsyncFunction("unregisterForNotificationsAsync") { promise: Promise ->
      val applicationContext = context
      val instance = getFirebaseMessagingInstance(promise) ?: return@AsyncFunction
      val unregistration = if (isFcmInstallationIdEnabled) instance.unregister() else instance.deleteToken()
      unregistration.addOnCompleteListener { task ->
        if (!task.isSuccessful) {
          val exception = task.exception
          promise.reject(UNREGISTER_FOR_NOTIFICATIONS_FAIL_CODE, "Unregistering for notifications failed: ${exception?.message ?: "unknown"}", exception)
          return@addOnCompleteListener
        }
        if (isFcmInstallationIdEnabled) {
          invalidateRegistration(applicationContext)
        }
        promise.resolve(null)
      }
    }
  }

  private fun registerInstallation(
    messaging: FirebaseMessaging,
    installations: FirebaseInstallations,
    retryOnRotation: Boolean
  ): Task<String> {
    // register() returns no ID. FIS can rotate it during registration, including on an FID conflict.
    return installations.id.onSuccessTask { before ->
      messaging.register().onSuccessTask { installations.id }.onSuccessTask { after ->
        when {
          before == after -> Tasks.forResult(after)
          retryOnRotation -> registerInstallation(messaging, installations, retryOnRotation = false)
          else -> Tasks.forException(IllegalStateException("The Firebase installation ID changed during registration."))
        }
      }
    }
  }

  private fun getFirebaseMessagingInstance(promise: Promise): FirebaseMessaging? {
    return try {
      FirebaseMessaging.getInstance()
    } catch (e: IllegalStateException) {
      promise.reject(
        REGISTRATION_FAIL_CODE,
        "Unable to get Firebase Messaging instance. Did you configure `googleServicesFile` path in app config? Make sure to complete the guide at https://docs.expo.dev/push-notifications/fcm-credentials/ : ${e.message}",
        e
      )
      null
    }
  }
}
