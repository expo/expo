package expo.modules.updates

import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import androidx.test.internal.runner.junit4.AndroidJUnit4ClassRunner
import expo.modules.updates.UpdatesConfiguration.Companion.UPDATES_CONFIGURATION_RUNTIME_VERSION_READ_FINGERPRINT_FILE_SENTINEL
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkObject
import org.junit.Assert
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4ClassRunner::class)
class UpdatesConfigurationInstrumentationTest {
  @Before
  fun setUp() {
    mockkObject(UpdatesConfigurationOverride.Companion)
    every { UpdatesConfigurationOverride.Companion.load(any()) } returns null
  }

  @Test
  fun test_runtimeVersion_stripsPrefix() {
    val testPackageName = "test"
    val testRuntimeVersion = "3.14"

    val context = mockk<Context> {
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putString(
              "expo.modules.updates.EXPO_UPDATE_URL",
              "https://example.com"
            )
            putString(
              "expo.modules.updates.EXPO_RUNTIME_VERSION",
              String.format("string:%s", testRuntimeVersion)
            )
          }
        }
      }
    }
    val config = UpdatesConfiguration(context, null)
    Assert.assertEquals(config.runtimeVersionRaw, testRuntimeVersion)
  }

  @Test
  fun test_runtimeVersion_worksWithoutPrefix() {
    val testPackageName = "test"
    val testRuntimeVersion = "3.14"

    val context = mockk<Context> {
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putString(
              "expo.modules.updates.EXPO_UPDATE_URL",
              "https://example.com"
            )
            putString("expo.modules.updates.EXPO_RUNTIME_VERSION", testRuntimeVersion)
          }
        }
      }
    }
    val config = UpdatesConfiguration(context, null)
    Assert.assertEquals(config.runtimeVersionRaw, testRuntimeVersion)
  }

  @Test
  fun test_defaultValues() {
    val testPackageName = "test"
    val context = mockk<Context> {
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putString(
              "expo.modules.updates.EXPO_UPDATE_URL",
              "https://example.com"
            )
          }
        }
      }
    }

    val config = UpdatesConfiguration(context, null)
    Assert.assertEquals(0, config.launchWaitMs)
    Assert.assertEquals(UpdatesConfiguration.CheckAutomaticallyConfiguration.ALWAYS, config.checkOnLaunch)
    Assert.assertEquals(true, config.hasEmbeddedUpdate)
    Assert.assertEquals(false, config.codeSigningIncludeManifestResponseCertificateChain)
    Assert.assertEquals(2, config.maxUpdatesToKeep)
  }

  @Test
  fun test_primitiveTypeFields_nonDefaultValues() {
    val testPackageName = "test"
    val context = mockk<Context> {
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putString(
              "expo.modules.updates.EXPO_UPDATE_URL",
              "https://example.com"
            )
            putInt("expo.modules.updates.EXPO_UPDATES_LAUNCH_WAIT_MS", 1000)
            putBoolean("expo.modules.updates.HAS_EMBEDDED_UPDATE", false)
            putBoolean("expo.modules.updates.CODE_SIGNING_INCLUDE_MANIFEST_RESPONSE_CERTIFICATE_CHAIN", true)
            putInt("expo.modules.updates.EXPO_UPDATES_MAX_UPDATES_TO_KEEP", 5)
            putBoolean("expo.modules.updates.USE_REACT_NATIVE_HTTP_CLIENT", false)
          }
        }
      }
    }

    val config = UpdatesConfiguration(context, null)
    Assert.assertEquals(1000, config.launchWaitMs)
    Assert.assertEquals(false, config.hasEmbeddedUpdate)
    Assert.assertEquals(true, config.codeSigningIncludeManifestResponseCertificateChain)
    Assert.assertEquals(5, config.maxUpdatesToKeep)
    Assert.assertEquals(false, config.useReactNativeHttpClient)
  }

  @Test
  fun shouldRejectMaxUpdatesToKeepBelowTwo() {
    val testPackageName = "test"
    val context = mockk<Context> {
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putString(
              "expo.modules.updates.EXPO_UPDATE_URL",
              "https://example.com"
            )
            putString("expo.modules.updates.EXPO_RUNTIME_VERSION", "1")
            putInt("expo.modules.updates.EXPO_UPDATES_MAX_UPDATES_TO_KEEP", 1)
          }
        }
      }
    }

    Assert.assertThrows(AssertionError::class.java) {
      UpdatesConfiguration(context, null)
    }
  }

  @Test
  fun shouldRejectInvalidRetentionOverridesWithoutCoercion() {
    val invalidValues = listOf(-1, 0, 1, 2.5, Double.NaN, Double.POSITIVE_INFINITY, Long.MAX_VALUE, "3", true)
    for (value in invalidValues) {
      Assert.assertThrows("value: $value", AssertionError::class.java) {
        UpdatesConfiguration(
          null,
          mapOf(
            UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY to Uri.parse("https://example.com"),
            UpdatesConfiguration.UPDATES_CONFIGURATION_MAX_UPDATES_TO_KEEP_KEY to value
          )
        )
      }
    }
  }

  @Test
  fun shouldRejectMalformedRetentionMetadata() {
    val metadataKey = "expo.modules.updates.EXPO_UPDATES_MAX_UPDATES_TO_KEEP"
    val invalidMetadata = listOf(
      Bundle().apply { putString(metadataKey, "3") },
      Bundle().apply { putBoolean(metadataKey, true) },
      Bundle().apply { putFloat(metadataKey, 2.5f) },
      Bundle().apply { putLong(metadataKey, Long.MAX_VALUE) },
      Bundle().apply { putInt(metadataKey, 1) }
    )
    for (metadata in invalidMetadata) {
      metadata.putString("expo.modules.updates.EXPO_UPDATE_URL", "https://example.com")
      val context = mockk<Context> {
        every { packageName } returns "test"
        every { packageManager } returns mockk {
          every { getApplicationInfo("test", PackageManager.GET_META_DATA) } returns mockk {
            metaData = metadata
          }
        }
      }
      Assert.assertThrows(AssertionError::class.java) { UpdatesConfiguration(context, null) }
    }
  }

  @Test
  fun shouldAcceptRetentionIntegerBoundaries() {
    for (value in listOf(2, 3, Int.MAX_VALUE)) {
      val config = UpdatesConfiguration(
        null,
        mapOf(
          UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY to Uri.parse("https://example.com"),
          UpdatesConfiguration.UPDATES_CONFIGURATION_MAX_UPDATES_TO_KEEP_KEY to value
        )
      )
      Assert.assertEquals(value, config.maxUpdatesToKeep)
    }
  }

  @Test
  fun test_initialization_mapTakesPrecedenceOverContext() {
    val testPackageName = "test"

    val context = mockk<Context> {
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putBoolean("expo.modules.updates.ENABLED", true)
            putString("expo.modules.updates.EXPO_SCOPE_KEY", "invalid")
            putString("expo.modules.updates.EXPO_UPDATE_URL", "http://invalid.com")
            putString("expo.modules.updates.EXPO_RUNTIME_VERSION", "invalid")
            putInt("expo.modules.updates.EXPO_UPDATES_LAUNCH_WAIT_MS", 9000)
            putInt("expo.modules.updates.EXPO_UPDATES_MAX_UPDATES_TO_KEEP", 9)
            putString("expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH", "ALWAYS")
            putBoolean("expo.modules.updates.HAS_EMBEDDED_UPDATE", true)
            putString("expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY", "{\"test\":\"invalid\"}")
            putString("expo.modules.updates.CODE_SIGNING_CERTIFICATE", "invalid")
            putString("expo.modules.updates.CODE_SIGNING_METADATA", "{\"test\":\"invalid\"}")
          }
        }
      }
    }

    val config = UpdatesConfiguration(
      context,
      mapOf(
        UpdatesConfiguration.UPDATES_CONFIGURATION_ENABLED_KEY to false,
        UpdatesConfiguration.UPDATES_CONFIGURATION_SCOPE_KEY_KEY to "override",
        UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY to Uri.parse("http://override.com"),
        UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY to mapOf("test" to "override"),
        UpdatesConfiguration.UPDATES_CONFIGURATION_RUNTIME_VERSION_KEY to "override",
        UpdatesConfiguration.UPDATES_CONFIGURATION_CHECK_ON_LAUNCH_KEY to "NEVER",
        UpdatesConfiguration.UPDATES_CONFIGURATION_LAUNCH_WAIT_MS_KEY to 1000,
        UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY to false,
        UpdatesConfiguration.UPDATES_CONFIGURATION_MAX_UPDATES_TO_KEEP_KEY to 4,
        UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE to "override",
        UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_METADATA to mapOf("test" to "override")
      )
    )

    Assert.assertEquals("override", config.scopeKey)
    Assert.assertEquals(Uri.parse("http://override.com"), config.updateUrl)
    Assert.assertEquals("override", config.runtimeVersionRaw)
    Assert.assertEquals(1000, config.launchWaitMs)
    Assert.assertEquals(UpdatesConfiguration.CheckAutomaticallyConfiguration.NEVER, config.checkOnLaunch)
    Assert.assertEquals(false, config.hasEmbeddedUpdate)
    Assert.assertEquals(4, config.maxUpdatesToKeep)
    Assert.assertEquals(mapOf("test" to "override"), config.requestHeaders)
    Assert.assertEquals("override", config.codeSigningCertificate)
    Assert.assertEquals(mapOf("test" to "override"), config.codeSigningMetadata)
  }

  @Test
  fun test_runtimeVersion_fingerprintReadFromFile() {
    val testPackageName = "test"
    val context = mockk<Context> {
      every { assets } returns mockk {
        every { open("fingerprint") } returns "testfingerprint".byteInputStream()
      }
      every { packageName } returns testPackageName
      every { packageManager } returns mockk {
        every { getApplicationInfo(testPackageName, PackageManager.GET_META_DATA) } returns mockk {
          metaData = Bundle().apply {
            putString(
              "expo.modules.updates.EXPO_UPDATE_URL",
              "https://example.com"
            )
            putString("expo.modules.updates.EXPO_RUNTIME_VERSION", UPDATES_CONFIGURATION_RUNTIME_VERSION_READ_FINGERPRINT_FILE_SENTINEL)
          }
        }
      }
    }

    val config = UpdatesConfiguration(context, null)
    Assert.assertEquals("testfingerprint", config.getRuntimeVersion())
  }
}
