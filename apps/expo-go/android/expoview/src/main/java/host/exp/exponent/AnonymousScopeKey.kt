// Copyright 2015-present 650 Industries. All rights reserved.
package host.exp.exponent

import android.util.Base64
import expo.modules.manifests.core.Manifest
import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal
import java.math.BigInteger
import java.net.URI
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec

/**
 * Checks the scope key of a project without an owner. Expo CLI puts a hash of its public key in the scope key,
 * and signs the full manifest together with a challenge that Expo Go sends in the manifest request. So another
 * server can neither claim the scope key nor reuse an old manifest.
 * Expo CLI has the same constants in `packages/@expo/cli/src/utils/anonymousScopeKey.ts`.
 */
internal object AnonymousScopeKey {
  const val CHALLENGE_HEADER = "Expo-Anonymous-Scope-Key-Challenge"
  private const val PREFIX = "@anonymous-key/"
  private const val SIGNED_MESSAGE_PREFIX = "expo-go-anonymous-scope-key-v1"
  private const val PUBLIC_KEY_HASH_LENGTH = 32

  // iOS accepts only P-256 keys. The order of the curve identifies P-256.
  private val P256_ORDER = BigInteger("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551", 16)

  /**
   * Returns a new random challenge for one app load. Expo Go sends it with each request of that load, and
   * expo-updates stores it with the update.
   */
  fun createChallenge(): String {
    val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
    return Base64.encodeToString(bytes, Base64.NO_WRAP)
  }

  /**
   * Returns whether the manifest has an `@anonymous-key/` scope key, which is valid only with a proof from [isProven].
   */
  fun isClaimed(manifest: Manifest): Boolean = manifest.getScopeKey().startsWith(PREFIX)

  /**
   * Returns whether the manifest has a valid signature of the challenge and of the full manifest, and the scope key
   * has the hash of the public key that made the signature.
   */
  fun isProven(manifestJson: JSONObject, challenge: String?): Boolean = try {
    val manifest = Manifest.fromManifestJson(manifestJson)
    val slug = manifest.getExpoClientConfigRootObject()?.opt("slug") as? String
    val identity = manifest.getExpoGoConfigRootObject()?.opt("anonymousIdentity") as? JSONObject
    if (!isClaimed(manifest) || challenge == null || slug == null || identity == null) {
      false
    } else {
      val publicKey = Base64.decode(identity.getString("publicKey"), Base64.DEFAULT)
      val signature = Base64.decode(identity.getString("signature"), Base64.DEFAULT)
      val signedManifest = identity.getString("signedManifest")
      val message = "$SIGNED_MESSAGE_PREFIX\n$challenge\n$signedManifest"

      val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(publicKey)) as ECPublicKey
      val verifier = Signature.getInstance("SHA256withECDSA").apply {
        initVerify(key)
        update(message.toByteArray(Charsets.UTF_8))
      }
      val publicKeyHash = MessageDigest.getInstance("SHA-256").digest(publicKey)
        .joinToString("") { "%02x".format(it) }
        .take(PUBLIC_KEY_HASH_LENGTH)

      key.params.order == P256_ORDER &&
        verifier.verify(signature) &&
        isManifest(manifestJson, equalTo = JSONObject(signedManifest)) &&
        manifest.getScopeKey() == "$PREFIX$slug-$publicKeyHash"
    }
  } catch (e: Exception) {
    false
  }

  /**
   * Compares the manifest that expo-updates returns with the signed manifest. expo-updates adds `isVerified`, and
   * resolves the asset URLs against the manifest URL. An absolute URL stays the same.
   */
  private fun isManifest(received: JSONObject, equalTo: JSONObject): Boolean {
    val receivedCopy = JSONObject(received.toString())
    receivedCopy.remove(ExponentManifest.MANIFEST_IS_VERIFIED_KEY)
    val expoGo = receivedCopy.optJSONObject("extra")?.optJSONObject("expoGo") ?: return false
    expoGo.remove("anonymousIdentity")

    val assetUrls = listOf(equalTo.getJSONObject("launchAsset").getString("url")) +
      (equalTo.optJSONArray("assets")?.let { assets -> List(assets.length()) { assets.getJSONObject(it).getString("url") } } ?: emptyList())
    return assetUrls.all(::isAbsoluteUrl) && isJsonEqual(receivedCopy, equalTo)
  }

  /**
   * A relative URL is not valid: it would resolve against the address of the server that sent the manifest, and
   * that server can be any server.
   */
  private fun isAbsoluteUrl(url: String): Boolean = runCatching { URI(url).isAbsolute }.getOrDefault(false)

  /**
   * `JSONObject` has no deep compare. A number can change its type after a JSON round trip, for example from
   * `1.0` to `1`, so numbers are compared by value.
   */
  private fun isJsonEqual(a: Any?, b: Any?): Boolean = when {
    a is JSONObject && b is JSONObject ->
      a.length() == b.length() && a.keys().asSequence().all { b.has(it) && isJsonEqual(a.get(it), b.get(it)) }
    a is JSONArray && b is JSONArray ->
      a.length() == b.length() && (0 until a.length()).all { isJsonEqual(a.get(it), b.get(it)) }
    a is Number && b is Number ->
      BigDecimal(a.toString()).compareTo(BigDecimal(b.toString())) == 0
    else -> a == b
  }
}
