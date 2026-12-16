package expo.modules.calendar.next

import expo.modules.calendar.next.domain.repositories.event.EventRepository
import expo.modules.calendar.next.domain.wrappers.EventId
import expo.modules.calendar.next.exceptions.EventNotFoundException
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExpoCalendarEventDeleteTest {
  @Test
  fun `given deleted event, when reading id and looking up by id, then preserves id and throws ERR_EVENT_NOT_FOUND`() = runTest {
    val eventId = EventId(42L)
    val eventRepository = mockk<EventRepository>()
    coEvery { eventRepository.remove(eventId) } returns true
    coEvery { eventRepository.findById(eventId) } returns null

    val event = ExpoCalendarEvent(
      eventRepository = eventRepository,
      attendeeRepository = mockk(),
      calendarRepository = mockk(),
      extendedPropertyRepository = mockk(),
      attendeeMapper = mockk(),
      eventMapper = mockk(),
      reminderMapper = mockk(),
      expoCalendarEventMapper = mockk(),
      extendedPropertyMapper = mockk(),
      instanceRepository = mockk(),
      reminderRepository = mockk(),
      data = ExpoCalendarEventData(
        id = "42",
        alarms = emptyList(),
        calendarId = "1",
        title = "Meeting",
        notes = "Notes",
        startDate = "2026-01-01T09:00:00.000Z",
        endDate = "2026-01-01T10:00:00.000Z",
        allDay = false,
        location = "Room 1",
        timeZone = "UTC",
        endTimeZone = "UTC",
        availability = null,
        organizerEmail = null,
        accessLevel = null,
        guestsCanModify = null,
        guestsCanInviteOthers = null,
        guestsCanSeeGuests = null,
        originalId = null,
        instanceId = null,
        recurrenceRule = null,
        status = null
      ),
      eventId = eventId
    )

    assertEquals("42", event.id)
    assertEquals("Meeting", event.title)

    event.delete()

    assertEquals("42", event.id)
    assertNull(event.title)
    assertNull(event.location)
    assertNull(event.notes)
    assertNull(event.alarms)
    assertNull(event.recurrenceRule)
    assertNull(event.startDate)
    assertNull(event.endDate)

    val result = runCatching { ExpoCalendarEvent.findById(event.id, eventRepository, mockk(), mockk()) }
    val error = result.exceptionOrNull()
    assertTrue(error is EventNotFoundException)
    assertEquals("ERR_EVENT_NOT_FOUND", (error as EventNotFoundException).code)
  }
}
