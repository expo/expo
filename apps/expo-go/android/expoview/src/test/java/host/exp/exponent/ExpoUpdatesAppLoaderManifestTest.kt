package host.exp.exponent

import expo.modules.manifests.core.Manifest
import host.exp.exponent.di.NativeModuleDepsProvider
import host.exp.exponent.exceptions.ManifestException
import host.exp.exponent.kernel.Kernel
import io.mockk.mockk
import org.json.JSONObject
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ExpoUpdatesAppLoaderManifestTest {
  @Before
  fun registerKernel() {
    NativeModuleDepsProvider.instance.add(Kernel::class.java, mockk<Kernel>(relaxed = true))
  }

  private fun loader() = ExpoUpdatesAppLoader("exp://192.168.1.2:8081", NoopCallback)

  private fun manifest(scopeKey: String) = JSONObject(
    """{ "metadata": {}, "extra": { "scopeKey": ${JSONObject.quote(scopeKey)} } }"""
  )

  @Test
  fun rejectsScopeKeysThatPointOutsideTheProjectFolder() {
    for (scopeKey in listOf("", ".", "..")) {
      assertThrows(ManifestException::class.java) {
        loader().processManifestJson(manifest(scopeKey), anonymousScopeKeyChallenge = null)
      }
    }
  }

  private object NoopCallback : ExpoUpdatesAppLoader.AppLoaderCallback {
    override fun onOptimisticManifest(optimisticManifest: Manifest) = Unit
    override fun onManifestCompleted(manifest: Manifest) = Unit
    override fun onBundleCompleted(localBundlePath: String) = Unit
    override fun emitEvent(params: JSONObject) = Unit
    override fun updateStatus(status: ExpoUpdatesAppLoader.AppLoaderStatus?) = Unit
    override fun onError(e: Exception) = Unit
  }
}
