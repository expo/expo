package expo.modules.calendar.next

import expo.modules.calendar.next.domain.repositories.event.EventRepository
import expo.modules.calendar.next.domain.wrappers.EventId
import expo.modules.calendar.next.exceptions.EventNotFoundException
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertTrue
import org.junit.Test

class ExpoCalendarEventLookupTest {
  @Test
  fun `given no event row, when findById, then throws EventNotFoundException`() = runTest {
    val repository = mockk<EventRepository>()
    coEvery { repository.findById(EventId(42)) } returns null

    val result = runCatching { ExpoCalendarEvent.findById("42", repository, mockk(), mockk()) }

    assertTrue(result.exceptionOrNull() is EventNotFoundException)
  }

  @Test
  fun `given non-numeric id, when findById, then throws EventNotFoundException`() = runTest {
    val repository = mockk<EventRepository>()

    val result = runCatching { ExpoCalendarEvent.findById("non-existent-event-id", repository, mockk(), mockk()) }

    assertTrue(result.exceptionOrNull() is EventNotFoundException)
  }
}
