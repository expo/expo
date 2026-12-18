package expo.modules.updates.codesigning

import okhttp3.Headers
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.asResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer

/**
 * These are generated using https://github.com/expo/code-signing-certificates/blob/main/scripts/generateCertificatesForTests.ts
 */
enum class TestCertificateType(val certName: String) {
  CHAIN_INTERMEDIATE("chainIntermediate"),
  CHAIN_LEAF("chainLeaf"),
  CHAIN_ROOT("chainRoot"),
  VALID("test"),

  // ML-DSA-87 certificates. MLDSA87_VALID and MLDSA87_VALIDITY_EXPIRED are generated with
  // @expo/code-signing-certificates, and MLDSA87_SIGNATURE_INVALID is MLDSA87_VALID with its last
  // byte changed. The others are generated with the OpenSSL 3.6.1 CLI and share one key, except
  // MLDSA87_UNKNOWN_CRITICAL_EXTENSION, which has its own key. Its extension 1.2.3.4 is critical.
  MLDSA87_VALID("mldsa87Test"),
  MLDSA87_OPENSSL("mldsa87OpenSSL"),
  MLDSA87_VALIDITY_EXPIRED("mldsa87ValidityExpired"),
  MLDSA87_SIGNATURE_INVALID("mldsa87SignatureInvalid"),
  MLDSA87_NOT_CODE_SIGNING_EXTENDED_USAGE("mldsa87NoCodeSigningExtendedUsage"),
  MLDSA87_NO_KEY_USAGE("mldsa87NoKeyUsage"),
  MLDSA87_EXPO_PROJECT_INFORMATION("mldsa87ExpoProjectInformation"),
  MLDSA87_UNKNOWN_CRITICAL_EXTENSION("mldsa87UnknownCriticalExtension"),

  // An RSA certificate with the key of VALID, generated with the OpenSSL 3.6.1 CLI. Its extension
  // 1.2.3.4.5 is not critical, and its value is the encoded object identifier of ML-DSA-87.
  RSA_WITH_MLDSA87_OBJECT_IDENTIFIER_EXTENSION("rsaWithMLDSA87ObjectIdentifierExtension")
}

fun getTestCertificate(testCertificateType: TestCertificateType): String {
  val resourcePath = "/certificates/${testCertificateType.certName}.pem"
  return CertificateFixtures::class.java
    .getResourceAsStream(resourcePath)
    ?.readBytes()
    ?.decodeToString()
    ?: throw IllegalStateException("Certificate not found: $resourcePath")
}

object CertificateFixtures {
  // Same test data as the original CertificateFixtures
  const val testExpoUpdatesManifestBody = "{\"id\":\"0754dad0-d200-d634-113c-ef1f26106028\",\"createdAt\":\"2021-11-23T00:57:14.437Z\",\"runtimeVersion\":\"1\",\"assets\":[{\"hash\":\"cb65fafb5ed456fc3ed8a726cf4087d37b875184eba96f33f6d99104e6e2266d\",\"key\":\"489ea2f19fa850b65653ab445637a181.jpg\",\"contentType\":\"image/jpeg\",\"url\":\"http://192.168.64.1:3000/api/assets?asset=updates/1/assets/489ea2f19fa850b65653ab445637a181&runtimeVersion=1&platform=android\",\"fileExtension\":\".jpg\"}],\"launchAsset\":{\"hash\":\"323ddd1968ee76d4ddbb16b04fb2c3f1b6d1ab9b637d819699fecd6fa0ffb1a8\",\"key\":\"696a70cf7035664c20ea86f67dae822b.bundle\",\"contentType\":\"application/javascript\",\"url\":\"http://192.168.64.1:3000/api/assets?asset=updates/1/bundles/android-696a70cf7035664c20ea86f67dae822b.js&runtimeVersion=1&platform=android\",\"fileExtension\":\".bundle\"},\"extra\":{\"scopeKey\":\"@test/app\",\"eas\":{\"projectId\":\"285dc9ca-a25d-4f60-93be-36dc312266d7\"}}}"
  const val testExpoUpdatesManifestBodySignature = "sig=\"iMU4xouvBS6f8Ttr2pUX+r5dJ51489SQfhHb4rG6uBhy5RxaY10o+DE3zVRyRH2yVnmp5Fe7bCQD+REZa0hvt/sKAp1aIhjH8Uv50hADwAPfbyDoOc3Kld2zOGTf70W5J6AyO5QczBrC+wB727CZU+mUkxT6rZ/uBwJVPHAF0qmNGnbJBhMRhGqSB1u/CO49Y7zQ1T53SQvcU2VDq2XtGnPDPCe4qYVV/0oLv1hDSzKqVs6IQu8OYfQwj3naGo3FBFj8fZFbcf8M3B2AU4Q5VigFpLi07rvPyCtDyD6BauU9yk5+sI9RPmm2XtCm1YFzYeicC9BN/QPCBQvj5b7ZIA==\""
  const val testExpoUpdatesManifestBodyValidChainLeafSignature = "sig=\"g94qm1faIg7u0CFJHb/dsk/+2GOsL9xidAbdVzwJXMkzZKaR/aoXkrUTVty1k8jJYIASLhqEQb3O4eBM0zCtzQPaquloxcLSGIA7dy2Yevnl2/HYu14Lmq6yCDMp9F47jtZdbJY+pDAg0D7SfoVkKpBwfoeP1ZXUxtbEBxxzpAkKNhAKmZ/A6VjStrxbTE6qaTEDCbQtOFiREAL2vD3fq9K02a3/PGYU7w7AS5TiPzQ+xCvXl6KOn15ZOZngZs/gvOHjDZbBJsMSzeXHUWDQ993aNzgtawFIgNJkVoiz9Z89LRdcCvCMFahpfUWQWIVsGp47scHMGX6s2PN0m/4S+A==\""

  // ML-DSA-87 signatures of testExpoUpdatesManifestBody: pure ML-DSA with an empty context string.
  // The first is made with the key of mldsa87Test.pem by @expo/code-signing-certificates. The second
  // is made with the key of mldsa87OpenSSL.pem (also the key of mldsa87ExpoProjectInformation.pem)
  // by the OpenSSL 3.6.1 CLI.
  const val testExpoUpdatesManifestBodyMLDSA87Signature = "sig=\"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\", keyid=\"test\", alg=\"ml-dsa-87\""
  const val testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature = "sig=\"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\", keyid=\"test\", alg=\"ml-dsa-87\""

  const val testExpoUpdatesManifestBodyIncorrectProjectId = "{\"id\":\"0754dad0-d200-d634-113c-ef1f26106028\",\"createdAt\":\"2021-11-23T00:57:14.437Z\",\"runtimeVersion\":\"1\",\"assets\":[{\"hash\":\"cb65fafb5ed456fc3ed8a726cf4087d37b875184eba96f33f6d99104e6e2266d\",\"key\":\"489ea2f19fa850b65653ab445637a181.jpg\",\"contentType\":\"image/jpeg\",\"url\":\"http://192.168.64.1:3000/api/assets?asset=updates/1/assets/489ea2f19fa850b65653ab445637a181&runtimeVersion=1&platform=android\",\"fileExtension\":\".jpg\"}],\"launchAsset\":{\"hash\":\"323ddd1968ee76d4ddbb16b04fb2c3f1b6d1ab9b637d819699fecd6fa0ffb1a8\",\"key\":\"696a70cf7035664c20ea86f67dae822b.bundle\",\"contentType\":\"application/javascript\",\"url\":\"http://192.168.64.1:3000/api/assets?asset=updates/1/bundles/android-696a70cf7035664c20ea86f67dae822b.js&runtimeVersion=1&platform=android\",\"fileExtension\":\".bundle\"},\"extra\":{\"scopeKey\":\"@test/app\",\"eas\":{\"projectId\":\"485dc9ca-a25d-4f60-93be-36dc312266d8\"}}}"
  const val testExpoUpdatesManifestBodyValidChainLeafSignatureIncorrectProjectId = "sig=\"Pqwt5yNggdCrXB1w+EeEl9ZLITZVdNeR99YRYw6la3P97xU6298eMs5Us3RNthy/DmsC1tEpqr9MZE4xv2b3l8DZTQ45OyH76TRzRKOtB+9t5VC3Zb/osYjkh/pexr7D9AopSbxNCrVLO3Ek/+2iPXhJAkO90oWpD1Axf7ZhfmzgD0t93lpCzNecyIz2/GRRA5us7VYCFJXkAF6MDzExGQmsWr4OvGpqxqYEHhLfrrFrr0aILCHRjiBlT6zhJi8RzpTPzmH3twq5LSVNES9aa5/VOCgrg2ci6rYXFbmLA4weUpzoEL1Hx88ONcchz7LuEg1zz8pJEJ0olzTGKpJFLQ==\""

  const val testDirectiveNoUpdateAvailable = "{\"type\":\"noUpdateAvailable\",\"extra\":{\"signingInfo\":{\"projectId\":\"285dc9ca-a25d-4f60-93be-36dc312266d7\",\"scopeKey\":\"@test/app\"}}}"
  const val testDirectiveNoUpdateAvailableSignature = "sig=\"pOGsNA2+mO+A+dBO1g3xfWCSRvgkHUwAHPJyGl7Eds/IIuo/pVIvJNsO5Op5hAGTpRnOW8BFSeIplCQ7axdg/xg0Z6my+Uy529t+H4ReSoXIiyOI6kG6Q/mgKjnXE7HQsF0q7ycZ7qytxp6C7Wxzy3maKvHTQbuIT+gIouCd4SGb8lg2Y6B/L/yjN1LiehaKizQPNOC4AIDO5SKl3Wk5aTdnr6JYld4nSno2kfalwHnQc1NxojXoMIwAM1LBq/1YIGV8shXNgXP03pvIDwiwa548VIdSe+v4BvSKVEZvNC8Uw06j0Y1lOWkGdl+UOWR1oOZvH6PdgYj6h3rzr2gBIg==\""
  const val testDirectiveNoUpdateAvailableValidChainLeafSignature = "sig=\"fuzNbhZ4msyGc3K8512kXQ5HNGo7+DJh++S6t+sn8PzWTnCdcdheJGMs3Irkv6rcgWE28FBiysdeH2whD25yn2AsL3EzlOkxPyT6TSkYUvcyobtBVAkpsN755XyNWnvGGMEg5UvadKqJvVJA4YpXe9CBYOq1pZoCnfKfHMHk6+pETVtup5WEpwVpeoEDHQduVAgIs3IfO7atJ+fHQH0YOlzqxKvabNyzp6vm3lEjo4y86/fZ9UzfXzMwEAJpslLadOAkiLvbPcRUMU+YRZCOj/aZ2mUZ7lq1PHLmdxCedEfOKpEUwV4sIM0rzccqRs7JanK41Du/9Jaz6grfrZ100Q==\""

  const val testDirectiveNoUpdateAvailableIncorrectProjectId = "{\"type\":\"noUpdateAvailable\",\"extra\":{\"signingInfo\":{\"projectId\":\"485dc9ca-a25d-4f60-93be-36dc312266d8\",\"scopeKey\":\"@test/app\"}}}"
  const val testDirectiveNoUpdateAvailableValidChainLeafSignatureIncorrectProjectId = "sig=\"a0k2BPevnRlBWK7w1vODW2s5iK7kt11THgawNWn4gTnwkRr/M3g4tIRsReyiRPF7+Ka5hkt9eq7LRfNuyVwaxXoJT8PrZtrrYCFfZ6ShozDH43rnE39bjkz0ORAfkUrpAoe0feZi28Vod4XCJ5LVElENULXrAxm03vYjDljMWEnW81ODm4Wp5K/9XyUYGwzKfsIMpA1pJ7J5t56I8zNFskyzH8UASlkLYHJtnu9Irpt2DppePCYdKke/dDWyokg4vl5G+k4mysbQ4osoIJNXzD8brwMXSc3dxTc5ZkTX2mGUmsjOa0lcNwCb0zbBbp4tUIJEf29zMxt2MOhfdE0DJQ==\""
}

object TestUtils {
  private fun MultipartBody.asResponseBody(): ResponseBody {
    val contentBuffer = Buffer().also { this.writeTo(it) }
    return contentBuffer.asResponseBody(this.contentType(), this.contentLength())
  }

  fun MultipartBody.asResponse(headers: Headers? = null) = Response.Builder()
    .request(Request.Builder().url("http://wat.com").build())
    .protocol(Protocol.HTTP_2)
    .message("")
    .also {
      if (headers != null) {
        it.headers(headers)
      }
    }
    .code(200)
    .body(this.asResponseBody())
    .build()

  fun String.asJSONResponse(headers: Headers? = null) = Response.Builder()
    .request(Request.Builder().url("http://wat.com").build())
    .protocol(Protocol.HTTP_2)
    .message("")
    .also {
      if (headers != null) {
        it.headers(headers)
      }
    }
    .code(200)
    .body(this.toResponseBody("application/json".toMediaType()))
    .build()
}
