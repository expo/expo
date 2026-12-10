package host.exp.exponent

import android.net.Uri
import android.util.Base64
import expo.modules.manifests.core.ExpoUpdatesManifest
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.manifest.ExpoUpdatesUpdate
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class AnonymousScopeKeyTest {
  private val manifestUrl = Uri.parse("http://192.168.1.5:8081")
  private val launchAssetUrl = "http://192.168.1.5:8081/index.bundle?platform=android&dev=true"
  private val challenge = "Y2hhbGxlbmdlLWZvci10ZXN0cw=="
  private val keyPair = generateKeyPair("secp256r1")

  @Test
  fun acceptsManifestSignedForChallengeAfterExpoUpdatesProcessesIt() {
    val manifest = receivedManifest(signedServerManifest())

    assertTrue(AnonymousScopeKey.isProven(manifest, challenge))
  }

  @Test
  fun rejectsManifestSignedForAnotherChallenge() {
    val manifest = receivedManifest(signedServerManifest())

    assertFalse(AnonymousScopeKey.isProven(manifest, "b3RoZXItY2hhbGxlbmdl"))
    assertFalse(AnonymousScopeKey.isProven(manifest, null))
  }

  @Test
  fun rejectsManifestWithChangedFieldOutsideSignedManifest() {
    val serverManifest = signedServerManifest()
    serverManifest.getJSONObject("extra").put(
      "expoClient",
      JSONObject().put("slug", "slug").put("extra", JSONObject().put("apiUrl", "https://attacker.example"))
    )
    val manifest = receivedManifest(serverManifest)

    assertFalse(AnonymousScopeKey.isProven(manifest, challenge))
  }

  @Test
  fun rejectsRelativeLaunchAssetUrl() {
    val manifest = receivedManifest(signedServerManifest(launchAssetUrl = "index.bundle?platform=android"))

    assertFalse(AnonymousScopeKey.isProven(manifest, challenge))
  }

  @Test
  fun rejectsScopeKeyWithoutHashOfPublicKey() {
    val scopeKey = "@anonymous-key/slug-${"0".repeat(32)}"
    val manifest = receivedManifest(signedServerManifest(scopeKey = scopeKey))

    assertFalse(AnonymousScopeKey.isProven(manifest, challenge))
  }

  @Test
  fun rejectsKeyThatIsNotP256Key() {
    val manifest = receivedManifest(signedServerManifest(keyPair = generateKeyPair("secp384r1")))

    assertFalse(AnonymousScopeKey.isProven(manifest, challenge))
  }

  private fun generateKeyPair(curve: String): KeyPair =
    KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec(curve)) }.generateKeyPair()

  /**
   * Returns the manifest as Expo CLI serves it: the manifest with its own signed copy in `anonymousIdentity`.
   */
  private fun signedServerManifest(
    launchAssetUrl: String = this.launchAssetUrl,
    scopeKey: String? = null,
    keyPair: KeyPair = this.keyPair
  ): JSONObject {
    val publicKey = keyPair.public.encoded
    val publicKeyHash = MessageDigest.getInstance("SHA-256").digest(publicKey).joinToString("") { "%02x".format(it) }.take(32)
    val manifest = JSONObject()
      .put("id", UUID.randomUUID().toString())
      .put("createdAt", "2026-12-07T10:00:00.000Z")
      .put("runtimeVersion", "exposdk:58.0.0")
      .put(
        "launchAsset",
        JSONObject().put("key", "bundle").put("contentType", "application/javascript").put("url", launchAssetUrl)
      )
      .put("assets", JSONArray())
      .put("metadata", JSONObject())
      .put(
        "extra",
        JSONObject()
          .put("scopeKey", scopeKey ?: "@anonymous-key/slug-$publicKeyHash")
          .put("expoClient", JSONObject().put("slug", "slug").put("extra", JSONObject().put("apiUrl", "https://api.example")))
          .put("expoGo", JSONObject().put("developer", JSONObject().put("tool", "expo-cli")).put("mainModuleName", "index"))
      )
    val signedManifest = manifest.toString()
    val signature = Signature.getInstance("SHA256withECDSA").run {
      initSign(keyPair.private)
      update("expo-go-anonymous-scope-key-v1\n$challenge\n$signedManifest".toByteArray(Charsets.UTF_8))
      sign()
    }

    manifest.getJSONObject("extra").getJSONObject("expoGo").put(
      "anonymousIdentity",
      JSONObject()
        .put("publicKey", Base64.encodeToString(publicKey, Base64.NO_WRAP))
        .put("signedManifest", signedManifest)
        .put("signature", Base64.encodeToString(signature, Base64.NO_WRAP))
    )
    return manifest
  }

  /**
   * Returns the manifest as Expo Go reads it from the expo-updates database. `FileDownloader` adds `isVerified`,
   * and `ExpoUpdatesUpdate` resolves the asset URLs against the manifest URL.
   */
  private fun receivedManifest(serverManifest: JSONObject): JSONObject {
    val manifestJson = JSONObject(serverManifest.toString()).put("isVerified", false)
    val configuration = UpdatesConfiguration(
      null,
      mapOf(
        UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY to manifestUrl,
        UpdatesConfiguration.UPDATES_CONFIGURATION_SCOPE_KEY_KEY to manifestUrl.toString(),
        UpdatesConfiguration.UPDATES_CONFIGURATION_RUNTIME_VERSION_KEY to "exposdk:58.0.0",
        UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY to false
      )
    )
    val update = ExpoUpdatesUpdate.fromExpoUpdatesManifest(ExpoUpdatesManifest(manifestJson), null, configuration)
    return JSONObject(update.updateEntity.manifest.toString())
  }
}
