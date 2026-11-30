package expo.modules.notifications.serverregistration

import android.content.Context
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import java.io.File

open class RegistrationInfo(private val context: Context) {
  companion object {
    const val REGISTRATION_INFO_FILE_NAME = "expo_notifications_registration_info.txt"
  }

  protected val nonBackedUpRegistrationInfoFile: File
    get() = File(context.noBackupFilesDir, REGISTRATION_INFO_FILE_NAME)

  fun get(): String? = if (nonBackedUpRegistrationInfoFile.exists()) {
    nonBackedUpRegistrationInfoFile.readText()
  } else {
    null
  }

  fun set(registrationInfo: String?) {
    val file = nonBackedUpRegistrationInfoFile
    if (registrationInfo != null) {
      file.writeText(registrationInfo)
    } else {
      try {
        Os.remove(file.path)
      } catch (e: ErrnoException) {
        if (e.errno != OsConstants.ENOENT) {
          throw e
        }
      }
    }
  }
}
