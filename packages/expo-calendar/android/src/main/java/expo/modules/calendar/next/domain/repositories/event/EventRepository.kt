package expo.modules.calendar.next.domain.repositories.event

import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.provider.CalendarContract
import expo.modules.calendar.exceptions.EventNotSavedException
import expo.modules.calendar.extensions.putBooleanAsInt
import expo.modules.calendar.extensions.toUtcMidnight
import expo.modules.calendar.next.domain.dto.event.EventExceptionInput
import expo.modules.calendar.next.domain.model.event.EventEntity
import expo.modules.calendar.next.domain.dto.event.EventInput
import expo.modules.calendar.next.domain.dto.event.EventUpdate
import expo.modules.calendar.next.domain.repositories.safeDelete
import expo.modules.calendar.next.domain.repositories.safeInsert
import expo.modules.calendar.next.domain.repositories.safeQuery
import expo.modules.calendar.next.domain.repositories.safeUpdate
import expo.modules.calendar.next.domain.wrappers.EventId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.TimeZone
import kotlin.time.Duration.Companion.milliseconds

class EventRepository(private val contentResolver: ContentResolver) {
  suspend fun findById(id: EventId): EventEntity? = withContext(Dispatchers.IO) {
    contentResolver.safeQuery(
      uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id.value),
      projection = FULL_PROJECTION,
      selection = "${CalendarContract.Events.DELETED} != 1"
    ).use { cursor ->
      cursor.takeIf { it.moveToFirst() }
        ?.toEventEntity()
    }
  }

  suspend fun insert(eventInput: EventInput): Long = withContext(Dispatchers.IO) {
    val uri = contentResolver.safeInsert(
      CalendarContract.Events.CONTENT_URI,
      eventInput.toContentValues()
    )
    return@withContext runCatching {
      requireNotNull(uri.lastPathSegment).toLong()
    }.onFailure { e ->
      throw EventNotSavedException("Couldn't decode event ID from inserted content URI", cause = e)
    }.getOrThrow()
  }

  suspend fun update(id: EventId, eventUpdate: EventUpdate): Boolean = withContext(Dispatchers.IO) {
    val timedEvent = findTimedEventBecomingAllDay(id, eventUpdate)
    contentResolver.safeUpdate(
      uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id.value),
      values = eventUpdate.toContentValues(timedEvent)
    ) > 0
  }

  private suspend fun findTimedEventBecomingAllDay(id: EventId, eventUpdate: EventUpdate): EventEntity? {
    if (eventUpdate.allDay.optional != true) {
      return null
    }
    if (!eventUpdate.dtStart.isUndefined && !eventUpdate.dtEnd.isUndefined) {
      return null
    }
    return findById(id)?.takeIf { it.allDay != true }
  }

  suspend fun remove(id: EventId): Boolean = withContext(Dispatchers.IO) {
    contentResolver.safeDelete(
      uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id.value)
    ) > 0
  }

  suspend fun insertException(id: EventId, eventExceptionInput: EventExceptionInput) = withContext(Dispatchers.IO) {
    contentResolver.safeInsert(
      uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_EXCEPTION_URI, id.value),
      values = eventExceptionInput.toContentValues()
    )
  }

  private fun EventInput.toContentValues() = ContentValues().apply {
    val start = dtStart?.let {
      if (allDay == true) {
        it.toUtcMidnight(eventTimezone)
      } else {
        it
      }
    }
    val end = dtEnd?.let {
      if (allDay == true) {
        it.toUtcMidnight(eventTimezone)
      } else {
        it
      }
    }
    start?.let {
      put(CalendarContract.Events.DTSTART, it)
    }
    end?.let {
      put(CalendarContract.Events.DTEND, it)
    }
    rrule?.let { recurrence ->
      if (recurrence.frequency.isEmpty()) {
        return@let
      }

      if (recurrence.endDate == null && recurrence.occurrence == null) {
        val eventStartDate = requireNotNull(start)
        val eventEndDate = requireNotNull(end)
        val duration = (eventEndDate - eventStartDate).milliseconds.inWholeSeconds

        putNull(CalendarContract.Events.LAST_DATE)
        putNull(CalendarContract.Events.DTEND)
        put(CalendarContract.Events.DURATION, "P${duration}S")
      }
      put(CalendarContract.Events.RRULE, recurrence.toRuleString())
    }

    availability?.let {
      put(CalendarContract.Events.AVAILABILITY, it.value)
    }
    title?.let {
      put(CalendarContract.Events.TITLE, it)
    }
    description?.let {
      put(CalendarContract.Events.DESCRIPTION, it)
    }
    eventLocation?.let {
      put(CalendarContract.Events.EVENT_LOCATION, it)
    }
    organizer?.let {
      put(CalendarContract.Events.ORGANIZER, it)
    }
    allDay?.let {
      putBooleanAsInt(CalendarContract.Events.ALL_DAY, it)
    }
    guestsCanModify?.let {
      putBooleanAsInt(CalendarContract.Events.GUESTS_CAN_MODIFY, it)
    }
    guestsCanInviteOthers?.let {
      putBooleanAsInt(CalendarContract.Events.GUESTS_CAN_INVITE_OTHERS, it)
    }
    guestsCanSeeGuests?.let {
      putBooleanAsInt(CalendarContract.Events.GUESTS_CAN_SEE_GUESTS, it)
    }
    accessLevel?.let {
      put(CalendarContract.Events.ACCESS_LEVEL, it.value)
    }

    val defaultTimezoneId = TimeZone.getDefault().id
    put(CalendarContract.Events.EVENT_TIMEZONE, eventTimezone ?: defaultTimezoneId)
    put(CalendarContract.Events.EVENT_END_TIMEZONE, eventEndTimezone ?: defaultTimezoneId)
    calendarId?.let {
      put(CalendarContract.Events.CALENDAR_ID, it.value)
    }
  }

  private fun EventUpdate.toContentValues(timedEvent: EventEntity?) = ContentValues().apply {
    val isAllDay = allDay.optional == true
    val start = dtStart.optional?.let {
      if (isAllDay) {
        it.toUtcMidnight(eventTimezone.optional)
      } else {
        it
      }
    }
    val end = dtEnd.optional?.let {
      if (isAllDay) {
        it.toUtcMidnight(eventTimezone.optional)
      } else {
        it
      }
    }
    if (!dtStart.isUndefined) {
      put(CalendarContract.Events.DTSTART, start)
    }
    if (!dtEnd.isUndefined) {
      put(CalendarContract.Events.DTEND, end)
    }
    if (timedEvent != null) {
      val timezone = eventTimezone.optional ?: timedEvent.eventTimezone
      if (dtStart.isUndefined) {
        timedEvent.dtStart?.let {
          put(CalendarContract.Events.DTSTART, it.toUtcMidnight(timezone))
        }
      }
      if (dtEnd.isUndefined) {
        timedEvent.dtEnd?.let {
          put(CalendarContract.Events.DTEND, it.toUtcMidnight(timezone))
        }
      }
    }

    if (!rrule.isUndefined) {
      val recurrence = rrule.optional
      if (recurrence != null && recurrence.frequency.isNotEmpty()) {
        if (recurrence.endDate == null && recurrence.occurrence == null) {
          val eventStartDate = start
            ?: throw IllegalArgumentException("Start date must be provided when updating recurrence rule without end date or occurrence count")
          val eventEndDate = end
            ?: throw IllegalArgumentException("End date must be provided when updating recurrence rule without end date or occurrence count")
          val duration = (eventEndDate - eventStartDate).milliseconds.inWholeSeconds
          putNull(CalendarContract.Events.LAST_DATE)
          putNull(CalendarContract.Events.DTEND)
          put(CalendarContract.Events.DURATION, "P${duration}S")
        }
        put(CalendarContract.Events.RRULE, recurrence.toRuleString())
      } else {
        putNull(CalendarContract.Events.RRULE)
      }
    }

    if (!availability.isUndefined) {
      put(CalendarContract.Events.AVAILABILITY, availability.optional?.value)
    }
    if (!title.isUndefined) {
      put(CalendarContract.Events.TITLE, title.optional)
    }
    if (!description.isUndefined) {
      put(CalendarContract.Events.DESCRIPTION, description.optional)
    }
    if (!eventLocation.isUndefined) {
      put(CalendarContract.Events.EVENT_LOCATION, eventLocation.optional)
    }
    if (!organizer.isUndefined) {
      put(CalendarContract.Events.ORGANIZER, organizer.optional)
    }
    if (!allDay.isUndefined) {
      putBooleanAsInt(CalendarContract.Events.ALL_DAY, allDay.optional)
    }
    if (!guestsCanModify.isUndefined) {
      putBooleanAsInt(CalendarContract.Events.GUESTS_CAN_MODIFY, guestsCanModify.optional)
    }
    if (!guestsCanInviteOthers.isUndefined) {
      putBooleanAsInt(CalendarContract.Events.GUESTS_CAN_INVITE_OTHERS, guestsCanInviteOthers.optional)
    }
    if (!guestsCanSeeGuests.isUndefined) {
      putBooleanAsInt(CalendarContract.Events.GUESTS_CAN_SEE_GUESTS, guestsCanSeeGuests.optional)
    }
    if (!accessLevel.isUndefined) {
      put(CalendarContract.Events.ACCESS_LEVEL, accessLevel.optional?.value)
    }
    if (!eventTimezone.isUndefined) {
      put(CalendarContract.Events.EVENT_TIMEZONE, eventTimezone.optional)
    }
    if (!eventEndTimezone.isUndefined) {
      put(CalendarContract.Events.EVENT_END_TIMEZONE, eventEndTimezone.optional)
    }
  }

  companion object {
    val FULL_PROJECTION = arrayOf(
      CalendarContract.Events._ID,
      CalendarContract.Events.ACCESS_LEVEL,
      CalendarContract.Events.ALL_DAY,
      CalendarContract.Events.AVAILABILITY,
      CalendarContract.Events.CALENDAR_ID,
      CalendarContract.Events.DESCRIPTION,
      CalendarContract.Events.DTEND,
      CalendarContract.Events.DTSTART,
      CalendarContract.Events.EVENT_END_TIMEZONE,
      CalendarContract.Events.EVENT_LOCATION,
      CalendarContract.Events.EVENT_TIMEZONE,
      CalendarContract.Events.GUESTS_CAN_INVITE_OTHERS,
      CalendarContract.Events.GUESTS_CAN_MODIFY,
      CalendarContract.Events.GUESTS_CAN_SEE_GUESTS,
      CalendarContract.Events.ORGANIZER,
      CalendarContract.Events.ORIGINAL_ID,
      CalendarContract.Events.RRULE,
      CalendarContract.Events.STATUS,
      CalendarContract.Events.TITLE
    )
  }
}
