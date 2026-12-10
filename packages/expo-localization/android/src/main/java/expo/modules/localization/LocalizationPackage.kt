package expo.modules.localization

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import androidx.core.content.ContextCompat
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import java.util.concurrent.CopyOnWriteArrayList

object Notifier {
  private val observers = CopyOnWriteArrayList<() -> Unit>()

  fun registerObserver(observer: () -> Unit) {
    observers.add(observer)
  }

  fun deregisterObserver(observer: () -> Unit) {
    observers.remove(observer)
  }

  fun notifyObservers() {
    observers.forEach { it() }
  }
}

// TODO: Move to new listener API once it's available
class LocalizationPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context?): List<ApplicationLifecycleListener> {
    return listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        super.onCreate(application)

        val filter = IntentFilter().apply {
          // The system sends it when the user changes the 24-hour setting.
          addAction(Intent.ACTION_TIME_CHANGED)
          addAction(Intent.ACTION_TIMEZONE_CHANGED)
        }

        val receiver = object : BroadcastReceiver() {
          override fun onReceive(context: Context, intent: Intent) {
            Notifier.notifyObservers()
          }
        }

        ContextCompat.registerReceiver(application, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
      }

      override fun onConfigurationChanged(newConfig: Configuration?) {
        super.onConfigurationChanged(newConfig)
        Notifier.notifyObservers()
      }
    })
  }
}
