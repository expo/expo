package expo.modules.calendar.next

import expo.modules.calendar.next.domain.repositories.calendar.CalendarRepository
import expo.modules.calendar.next.domain.wrappers.CalendarId
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExpoCalendarDeleteTest {
  @Test
  fun `given deleted calendar, when reading properties, then preserves only id`() = runTest {
    val calendarId = CalendarId(42L)
    val calendarRepository = mockk<CalendarRepository>()
    coEvery { calendarRepository.delete(calendarId) } returns true

    val calendar = ExpoCalendar(
      calendarRepository = calendarRepository,
      eventRepository = mockk(),
      reminderRepository = mockk(),
      instanceRepository = mockk(),
      eventFactory = mockk(),
      eventMapper = mockk(),
      calendarMapper = mockk(),
      reminderMapper = mockk(),
      calendarId = calendarId,
      data = ExpoCalendarData(
        accessLevel = null,
        allowedAttendeeTypes = emptyList(),
        allowedAvailabilities = emptyList(),
        allowedReminders = emptyList(),
        allowsModifications = true,
        color = null,
        id = "42",
        isPrimary = false,
        isSynced = true,
        isVisible = true,
        name = "work",
        ownerAccount = null,
        source = null,
        timeZone = "UTC",
        title = "Work"
      )
    )

    assertEquals("42", calendar.id)
    assertEquals("Work", calendar.title)
    assertFalse(calendar.isDeleted)

    calendar.delete()

    assertEquals("42", calendar.id)
    assertNull(calendar.title)
    assertTrue(calendar.isDeleted)
  }
}
