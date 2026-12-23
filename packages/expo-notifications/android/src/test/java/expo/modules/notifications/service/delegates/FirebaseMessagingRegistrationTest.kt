package expo.modules.notifications.service.delegates

import expo.modules.notifications.service.ExpoFirebaseMessagingService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

@RunWith(RobolectricTestRunner::class)
class FirebaseMessagingRegistrationTest {
  @Test
  fun `a listener receives the latest FID registered before React started`() {
    val delegate = FirebaseMessagingDelegate(RuntimeEnvironment.getApplication())
    val received = mutableListOf<String>()
    val listener: (String) -> Unit = { received.add(it) }
    delegate.onRegistered("first")
    delegate.onRegistered("second")
    FirebaseMessagingDelegate.addRegistrationListener(listener)
    try {
      assertEquals(listOf("second"), received)
    } finally {
      FirebaseMessagingDelegate.removeRegistrationListener(listener)
    }
  }

  @Test
  fun `an external unregistration invalidates the last upload and clears an undelivered callback`() {
    val context = RuntimeEnvironment.getApplication()
    val service = Robolectric.buildService(ExpoFirebaseMessagingService::class.java).create().get()
    val before = FirebaseMessagingDelegate.getFcmRegistrationGeneration(context)
    service.onRegistered("fid")
    service.onUnregistered("fid")
    val after = FirebaseMessagingDelegate.getFcmRegistrationGeneration(context)
    assertNotEquals(before, after)
    service.onUnregistered("fid")
    assertEquals(after, FirebaseMessagingDelegate.getFcmRegistrationGeneration(context))

    val received = mutableListOf<String>()
    val listener: (String) -> Unit = { received.add(it) }
    FirebaseMessagingDelegate.addRegistrationListener(listener)
    try {
      assertEquals(emptyList<String>(), received)
      service.onRegistered("fid")
      assertEquals(listOf("fid"), received)
      service.onUnregistered("fid")
      assertNotEquals(after, FirebaseMessagingDelegate.getFcmRegistrationGeneration(context))
    } finally {
      FirebaseMessagingDelegate.removeRegistrationListener(listener)
    }
  }
}
