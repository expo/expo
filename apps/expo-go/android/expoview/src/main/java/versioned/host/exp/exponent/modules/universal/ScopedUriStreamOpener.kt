package versioned.host.exp.exponent.modules.universal

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.system.Os
import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.network.UriStreamOpener
import expo.modules.adapters.react.NativeModulesProxy
import expo.modules.kotlin.services.FilePermissionService
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream

object ScopedUriStreamOpener : UriStreamOpener {
  override fun open(context: Context, uri: Uri): InputStream? {
    val resolver = context.contentResolver
    if (uri.scheme == ContentResolver.SCHEME_ANDROID_RESOURCE) {
      return resolver.openInputStream(uri)
    }
    val unavailable = "Cannot read '$uri' because it is missing or outside the directories that this project can access"
    val descriptor = try {
      resolver.openAssetFileDescriptor(uri, "r") ?: return null
    } catch (_: FileNotFoundException) {
      throw FileNotFoundException(unavailable)
    }
    val isReadable = runCatching { canRead(context, descriptor.parcelFileDescriptor) }.getOrDefault(false)
    if (!isReadable) {
      descriptor.close()
      throw FileNotFoundException(unavailable)
    }
    return try {
      descriptor.createInputStream()
    } catch (e: IOException) {
      descriptor.close()
      throw e
    }
  }

  private fun canRead(context: Context, descriptor: ParcelFileDescriptor): Boolean {
    val file = File(Os.readlink("/proc/self/fd/${descriptor.fd}")).canonicalFile
    if (!file.startsWith(File(context.applicationInfo.dataDir).canonicalFile)) {
      return true
    }
    val proxy = (context as? ReactContext)?.getNativeModule("NativeUnimoduleProxy") as? NativeModulesProxy
    val appContext = proxy?.kotlinInteropModuleRegistry?.appContext ?: return false
    return appContext.filePermission.getPathPermissions(context, file.path).contains(FilePermissionService.Permission.READ)
  }
}
