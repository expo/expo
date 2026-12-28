package expo.modules.location.taskConsumers

import android.os.PersistableBundle
import expo.modules.location.records.MotionActivitiesRecord
import expo.modules.location.records.MotionActivityConfidence
import expo.modules.location.records.MotionActivityObjectRecord
import expo.modules.location.records.MotionActivityStateRecord
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MotionActivityTaskConsumerTest {
  private fun createConsumer(): MotionActivityTaskConsumer {
    return MotionActivityTaskConsumer(RuntimeEnvironment.getApplication(), null)
  }

  @Test
  fun `toBundle converts motion activity PersistableBundle without ClassCastException warnings`() {
    val consumer = createConsumer()
    val timestamp = 1_700_000_000_000.0
    val record = MotionActivityObjectRecord(
      activities = MotionActivitiesRecord(
        automotive = MotionActivityStateRecord(detected = false, confidence = MotionActivityConfidence.LOW),
        cycling = MotionActivityStateRecord(detected = false, confidence = MotionActivityConfidence.LOW),
        running = MotionActivityStateRecord(detected = false, confidence = MotionActivityConfidence.LOW),
        walking = MotionActivityStateRecord(detected = true, confidence = MotionActivityConfidence.HIGH),
        stationary = MotionActivityStateRecord(detected = true, confidence = MotionActivityConfidence.MEDIUM),
        unknown = MotionActivityStateRecord(detected = false, confidence = MotionActivityConfidence.LOW)
      ),
      timestamp = timestamp
    )
    val persistable = record.toPersistableBundle()

    ShadowLog.clear()
    val bundle = with(consumer) { persistable.toBundle() }

    val conversionLogs = ShadowLog.getLogsForTag("Bundle")
    assertTrue(
      "Expected no Bundle warnings during toBundle(), got: ${conversionLogs.map { "${it.msg} (${it.throwable})" }}",
      conversionLogs.isEmpty() && conversionLogs.none { it.throwable is ClassCastException }
    )

    assertEquals(timestamp, bundle.getDouble("timestamp"), 0.0)
    val activities = bundle.getBundle("activities")
    assertNotNull(activities)
    activities!!

    val expectedStates = mapOf(
      "automotive" to (false to MotionActivityConfidence.LOW.value),
      "cycling" to (false to MotionActivityConfidence.LOW.value),
      "running" to (false to MotionActivityConfidence.LOW.value),
      "walking" to (true to MotionActivityConfidence.HIGH.value),
      "stationary" to (true to MotionActivityConfidence.MEDIUM.value),
      "unknown" to (false to MotionActivityConfidence.LOW.value)
    )
    for ((key, expected) in expectedStates) {
      val stateBundle = activities.getBundle(key)
      assertNotNull("Expected nested Bundle for '$key'", stateBundle)
      assertEquals(expected.first, stateBundle!!.getBoolean("detected"))
      assertEquals(expected.second, stateBundle.getInt("confidence"))
    }

    assertTrue(
      "Expected no Bundle warnings when reading nested bundles",
      ShadowLog.getLogsForTag("Bundle").isEmpty()
    )
  }

  @Test
  fun `toBundle preserves mixed primitives arrays and nested bundles without warnings`() {
    val consumer = createConsumer()
    val persistable = PersistableBundle().apply {
      putString("text", "expo")
      putInt("intVal", 42)
      putLong("longVal", 9_000_000_000L)
      putDouble("doubleVal", 3.14)
      putBoolean("boolVal", true)
      putIntArray("intArr", intArrayOf(1, 2, 3))
      putDoubleArray("doubleArr", doubleArrayOf(1.5, 2.5))
      putStringArray("strArr", arrayOf("a", "b"))
      putString("nullable", null)
      putPersistableBundle("emptyNested", PersistableBundle())
      putPersistableBundle(
        "nested",
        PersistableBundle().apply {
          putString("level1", "one")
          putPersistableBundle(
            "deep",
            PersistableBundle().apply {
              putInt("level2", 2)
              putBoolean("deepFlag", false)
            }
          )
        }
      )
    }

    ShadowLog.clear()
    val bundle = with(consumer) { persistable.toBundle() }

    assertTrue(
      "Expected no Bundle warnings during toBundle()",
      ShadowLog.getLogsForTag("Bundle").isEmpty()
    )

    assertEquals("expo", bundle.getString("text"))
    assertEquals(42, bundle.getInt("intVal"))
    assertEquals(9_000_000_000L, bundle.getLong("longVal"))
    assertEquals(3.14, bundle.getDouble("doubleVal"), 0.0)
    assertTrue(bundle.getBoolean("boolVal"))
    assertArrayEquals(intArrayOf(1, 2, 3), bundle.getIntArray("intArr"))
    assertArrayEquals(doubleArrayOf(1.5, 2.5), bundle.getDoubleArray("doubleArr"), 0.0)
    assertArrayEquals(arrayOf("a", "b"), bundle.getStringArray("strArr"))
    assertTrue(bundle.containsKey("nullable"))
    assertNull(bundle.getString("nullable"))

    val emptyNested = bundle.getBundle("emptyNested")
    assertNotNull(emptyNested)
    assertTrue(emptyNested!!.isEmpty)

    val nested = bundle.getBundle("nested")
    assertNotNull(nested)
    assertEquals("one", nested!!.getString("level1"))

    val deep = nested.getBundle("deep")
    assertNotNull(deep)
    assertEquals(2, deep!!.getInt("level2"))
    assertFalse(deep.getBoolean("deepFlag"))

    assertTrue(
      "Expected no Bundle warnings when reading nested bundles",
      ShadowLog.getLogsForTag("Bundle").isEmpty()
    )
  }
}
