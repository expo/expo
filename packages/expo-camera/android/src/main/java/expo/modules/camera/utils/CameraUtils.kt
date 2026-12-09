package expo.modules.camera.utils

import android.content.Context
import android.content.pm.PackageManager
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraManager

object CameraUtils {
  private const val GOOGLE_PLAY_STORE_PACKAGE = "com.android.vending"

  fun hasGooglePlayServices(context: Context?): Boolean {
    if (context == null) {
      return false
    }
    return try {
      context.packageManager
        .getPackageInfo(GOOGLE_PLAY_STORE_PACKAGE, 0)
      true
    } catch (_: PackageManager.NameNotFoundException) {
      false
    }
  }

  fun isMLKitBarcodeScannerAvailable(): Boolean {
    return try {
      Class.forName("com.google.mlkit.vision.barcode.BarcodeScanning")
      true
    } catch (_: ClassNotFoundException) {
      false
    }
  }

  fun isMLKitDocumentScannerAvailable(): Boolean {
    return try {
      Class.forName("com.google.mlkit.vision.documentscanner.GmsDocumentScanning")
      true
    } catch (_: ClassNotFoundException) {
      false
    }
  }

  fun isMLKitAvailable(context: Context?): Boolean {
    if (!hasGooglePlayServices(context)) {
      return false
    }

    return isMLKitBarcodeScannerAvailable()
  }

  fun hasCamera(context: Context?): Boolean {
    val cameraManager = context?.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return false
    return try {
      cameraManager.cameraIdList.isNotEmpty()
    } catch (_: CameraAccessException) {
      false
    }
  }
}
