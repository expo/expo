package expo.modules.calendar.next

import expo.modules.calendar.next.domain.model.attendee.AttendeeEntity
import expo.modules.calendar.next.domain.repositories.attendee.AttendeeRepository
import expo.modules.calendar.next.domain.wrappers.AttendeeId
import expo.modules.calendar.next.mappers.AttendeeMapper
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ExpoCalendarAttendeeDeleteTest {
  @Test
  fun `given deleted attendee, when reading properties, then preserves only id`() = runTest {
    val attendeeId = AttendeeId(42L)
    val repository = mockk<AttendeeRepository>()
    coEvery { repository.delete(attendeeId) } returns true

    val attendee = ExpoCalendarAttendee(
      entity = AttendeeEntity(
        id = attendeeId,
        email = "guest@example.com",
        name = "Guest",
        role = null,
        status = null,
        type = null
      ),
      mapper = AttendeeMapper(),
      repository = repository
    )

    assertEquals("42", attendee.id)
    assertEquals("Guest", attendee.name)

    attendee.delete()

    assertEquals("42", attendee.id)
    assertNull(attendee.name)
    assertNull(attendee.email)
  }
}
