package expo.modules.calendar.next.domain.repositories.event

import android.content.ContentResolver
import android.content.ContentValues
import android.net.Uri
import android.provider.CalendarContract
import expo.modules.calendar.next.domain.dto.event.EventInput
import expo.modules.calendar.next.domain.dto.event.EventUpdate
import expo.modules.calendar.next.domain.wrappers.CalendarId
import expo.modules.calendar.next.domain.wrappers.EventId
import expo.modules.kotlin.types.ValueOrUndefined
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import kotlinx.coroutines.test.runTest
import org.junit.Assert
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class EventRepositoryTest {
  private val contentResolver = mockk<ContentResolver>()
  private val repository = EventRepository(contentResolver)

  // region insert

  @Test
  fun `given all-day EventInput, when insert, then writes ALL_DAY as integer 1`() = runTest {
    // Given
    val valuesSlot = slot<ContentValues>()
    val insertedUri = mockk<Uri>()
    every { insertedUri.lastPathSegment } returns "42"
    every { contentResolver.insert(any(), capture(valuesSlot)) } returns insertedUri

    val input = EventInput(
      calendarId = CalendarId(1L),
      title = "All day",
      dtStart = 1853798400000L,
      dtEnd = 1853884800000L,
      allDay = true,
      eventTimezone = "UTC"
    )

    // When
    val result = repository.insert(input)

    // Then
    Assert.assertEquals(42L, result)
    Assert.assertEquals(1, valuesSlot.captured.get(CalendarContract.Events.ALL_DAY))
    Assert.assertEquals(1, valuesSlot.captured.getAsInteger(CalendarContract.Events.ALL_DAY))
  }

  @Test
  fun `given guest flags in EventInput, when insert, then writes them as integers`() = runTest {
    // Given
    val valuesSlot = slot<ContentValues>()
    val insertedUri = mockk<Uri>()
    every { insertedUri.lastPathSegment } returns "42"
    every { contentResolver.insert(any(), capture(valuesSlot)) } returns insertedUri

    val input = EventInput(
      calendarId = CalendarId(1L),
      guestsCanModify = true,
      guestsCanInviteOthers = false,
      guestsCanSeeGuests = true
    )

    // When
    repository.insert(input)

    // Then
    Assert.assertEquals(1, valuesSlot.captured.get(CalendarContract.Events.GUESTS_CAN_MODIFY))
    Assert.assertEquals(0, valuesSlot.captured.get(CalendarContract.Events.GUESTS_CAN_INVITE_OTHERS))
    Assert.assertEquals(1, valuesSlot.captured.get(CalendarContract.Events.GUESTS_CAN_SEE_GUESTS))
  }

  @Test
  fun `given EventInput without allDay, when insert, then does not write ALL_DAY`() = runTest {
    // Given
    val valuesSlot = slot<ContentValues>()
    val insertedUri = mockk<Uri>()
    every { insertedUri.lastPathSegment } returns "42"
    every { contentResolver.insert(any(), capture(valuesSlot)) } returns insertedUri

    // When
    repository.insert(EventInput(calendarId = CalendarId(1L)))

    // Then
    Assert.assertFalse(valuesSlot.captured.containsKey(CalendarContract.Events.ALL_DAY))
  }

  // endregion

  // region update

  @Test
  fun `given allDay false in EventUpdate, when update, then writes ALL_DAY as integer 0`() = runTest {
    // Given
    val valuesSlot = slot<ContentValues>()
    every { contentResolver.update(any(), capture(valuesSlot), any(), any()) } returns 1

    val update = EventUpdate(allDay = ValueOrUndefined.Value(false))

    // When
    val result = repository.update(EventId(42L), update)

    // Then
    Assert.assertTrue(result)
    Assert.assertEquals(0, valuesSlot.captured.get(CalendarContract.Events.ALL_DAY))
    Assert.assertEquals(0, valuesSlot.captured.getAsInteger(CalendarContract.Events.ALL_DAY))
  }

  @Test
  fun `given allDay null in EventUpdate, when update, then writes ALL_DAY as null`() = runTest {
    // Given
    val valuesSlot = slot<ContentValues>()
    every { contentResolver.update(any(), capture(valuesSlot), any(), any()) } returns 1

    val update = EventUpdate(allDay = ValueOrUndefined.Value(null))

    // When
    repository.update(EventId(42L), update)

    // Then
    Assert.assertTrue(valuesSlot.captured.containsKey(CalendarContract.Events.ALL_DAY))
    Assert.assertNull(valuesSlot.captured.get(CalendarContract.Events.ALL_DAY))
  }

  @Test
  fun `given allDay undefined in EventUpdate, when update, then does not write ALL_DAY`() = runTest {
    // Given
    val valuesSlot = slot<ContentValues>()
    every { contentResolver.update(any(), capture(valuesSlot), any(), any()) } returns 1

    // When
    repository.update(EventId(42L), EventUpdate(title = ValueOrUndefined.Value("Renamed")))

    // Then
    Assert.assertFalse(valuesSlot.captured.containsKey(CalendarContract.Events.ALL_DAY))
  }

  // endregion
}
