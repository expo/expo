package host.exp.exponent.webview

import com.facebook.react.bridge.BridgeReactContext
import host.exp.exponent.TestApplication
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.utils.ScopedContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewManager
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewModule
import versioned.host.exp.exponent.modules.api.webview.ScopedWebViewFileAccessPolicy
import java.io.File
import java.nio.file.Files
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ScopedWebViewTest {
  @Test
  fun `profileNameFor namespaces default, custom, and incognito profiles per project`() {
    val defaultA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", null, false)
    val defaultA2 = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "", false)
    val defaultB = ScopedRNCWebViewManager.profileNameFor("@expo/app-b", null, false)

    assertEquals(defaultA, defaultA2)
    assertNotEquals("Default", defaultA)
    assertNotEquals(defaultA, defaultB)

    val customDefaultA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "Default", false)
    val customDefaultB = ScopedRNCWebViewManager.profileNameFor("@expo/app-b", "Default", false)
    val customOtherA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "other", false)
    assertNotEquals("Default", customDefaultA)
    assertNotEquals(defaultA, customDefaultA)
    assertNotEquals(customDefaultA, customDefaultB)
    assertNotEquals(customDefaultA, customOtherA)

    val incognitoA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", null, true)
    val incognitoWithProfileA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "Default", true)
    val incognitoB = ScopedRNCWebViewManager.profileNameFor("@expo/app-b", null, true)
    assertEquals(incognitoA, incognitoWithProfileA)
    assertNotEquals(defaultA, incognitoA)
    assertNotEquals(customDefaultA, incognitoA)
    assertNotEquals(incognitoA, incognitoB)
  }

  @Test
  fun `fileAccessPolicy confines file URLs to the project scope`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/webview-a-$suffix")
    val keyB = ExperienceKey("@test/webview-b-$suffix")
    val scopedA = ScopedContext(context, keyA)
    val scopedB = ScopedContext(context, keyB)
    val policyA = ScopedWebViewFileAccessPolicy(scopedA, keyA)

    val externalDirA = context.getExternalFilesDir(null)?.let {
      File(it, "ExperienceData/${keyA.getUrlEncodedScopeKey()}").apply { mkdirs() }
    }
    val externalDirB = context.getExternalFilesDir(null)?.let {
      File(it, "ExperienceData/${keyB.getUrlEncodedScopeKey()}").apply { mkdirs() }
    }

    assertTrue(policyA.isUrlAllowed(null))
    assertTrue(policyA.isUrlAllowed(""))
    assertTrue(policyA.isUrlAllowed("https://expo.dev"))
    assertTrue(policyA.isUrlAllowed("about:blank"))
    assertTrue(policyA.isUrlAllowed("data:text/html,hi"))
    assertTrue(policyA.isUrlAllowed("file:///android_asset/index.html"))
    assertTrue(policyA.isUrlAllowed("file:///android_res/raw/page.html"))

    val allowedFiles = listOfNotNull(
      File(scopedA.filesDir, "index.html"),
      File(scopedA.cacheDir, "cached.html"),
      File(scopedA.noBackupFilesDir, "nobackup.html"),
      externalDirA?.let { File(it, "photo.jpg") }
    )
    for (file in allowedFiles) {
      assertTrue("Expected allowed file URL: ${file.absolutePath}", policyA.isUrlAllowed(file.toURI().toString()))
    }

    assertFalse(policyA.isUrlAllowed("file:///android_asset/../etc/hosts"))
    assertFalse(policyA.isUrlAllowed("file:///"))
    assertFalse(policyA.isUrlAllowed("file:///etc/hosts"))
    assertFalse(policyA.isUrlAllowed("file://localhost/etc/hosts"))
    assertFalse(policyA.isUrlAllowed("file:"))

    val peerFile = File(scopedB.filesDir, "secret.html")
    val sharedPrefsFile = File(context.applicationInfo.dataDir, "shared_prefs/auth.xml")
    val dotDotEscape = "${scopedA.filesDir.absolutePath}/../../${keyB.getUrlEncodedScopeKey()}/secret.html"
    assertFalse(policyA.isUrlAllowed(peerFile.toURI().toString()))
    assertFalse(policyA.isUrlAllowed(sharedPrefsFile.toURI().toString()))
    assertFalse(policyA.isUrlAllowed("file://$dotDotEscape"))
    if (externalDirB != null) {
      assertFalse(policyA.isUrlAllowed(File(externalDirB, "secret.jpg").toURI().toString()))
    }

    val symlink = File(scopedA.filesDir, "peer-link-$suffix").toPath()
    Files.deleteIfExists(symlink)
    Files.createSymbolicLink(symlink, scopedB.filesDir.toPath())
    try {
      val escapedFile = File(symlink.toFile(), "secret.html")
      assertFalse(policyA.isUrlAllowed(symlink.toUri().toString()))
      assertFalse(policyA.isUrlAllowed(escapedFile.toURI().toString()))
    } finally {
      Files.deleteIfExists(symlink)
    }
  }

  @Test
  fun `scopedRNCWebViewModule places captured files in per-project external dirs`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/capture-a-$suffix")
    val keyB = ExperienceKey("@test/capture-b-$suffix")
    val moduleA = ScopedRNCWebViewModule(BridgeReactContext(context), keyA)
    val moduleB = ScopedRNCWebViewModule(BridgeReactContext(context), keyB)

    val imageA = moduleA.createCapturedImageFileForTesting()
    val videoA = moduleA.createCapturedVideoFileForTesting()
    val imageB = moduleB.createCapturedImageFileForTesting()

    try {
      val baseExternalDir = context.getExternalFilesDir(null)!!
      val expectedDirA = File(baseExternalDir, "ExperienceData/${keyA.getUrlEncodedScopeKey()}").canonicalPath
      val expectedDirB = File(baseExternalDir, "ExperienceData/${keyB.getUrlEncodedScopeKey()}").canonicalPath

      assertEquals(expectedDirA, imageA.parentFile?.canonicalPath)
      assertEquals(expectedDirA, videoA.parentFile?.canonicalPath)
      assertEquals(expectedDirB, imageB.parentFile?.canonicalPath)
      assertTrue(imageA.name.startsWith("image-") && imageA.name.endsWith(".jpg"))
      assertTrue(videoA.name.startsWith("video-") && videoA.name.endsWith(".mp4"))
      assertNotEquals(imageA.parentFile?.canonicalPath, imageB.parentFile?.canonicalPath)
    } finally {
      imageA.delete()
      videoA.delete()
      imageB.delete()
    }
  }
}
