import {
  AlarmMethod,
  AttendeeRole,
  AttendeeStatus,
  AttendeeType,
  Availability,
  Calendar,
  CalendarAttendee,
  CalendarDialogResultActions,
  CalendarEvent,
  CalendarReminder,
  CalendarType,
  type CalendarDetails,
  EntityTypes,
  EventAccessLevel,
  EventStatus,
  Frequency,
  ReminderStatus,
} from 'expo-calendar';
import { PermissionStatus, UnavailabilityError } from 'expo-modules-core';
import { Platform } from 'react-native';

import * as TestUtils from '../TestUtils';
import type { JasmineInterface } from '../types';
import { requireNotNull } from '../utils/requireNotNull';
import { alertAndWaitForResponse } from './helpers';

export const name = 'Calendar';

const defaultCalendarData = {
  title: `Expo test-suite calendar ${new Date().toISOString()}`,
  color: '#4B968A',
  entityType: EntityTypes.EVENT,
  name: 'expo-test-suite-calendar',
  source: {
    isLocalAccount: true,
    name: 'expo',
    type: 'local',
  },
} satisfies CalendarDetails;

function createTestCalendar(patch: CalendarDetails = {}): Promise<Calendar> {
  return Calendar.create({
    ...defaultCalendarData,
    sourceId: pickCalendarSourceId(),
    ...patch,
  } satisfies CalendarDetails);
}

function pickCalendarSourceId() {
  if (Platform.OS !== 'ios') {
    return;
  }
  const sources = Calendar.getSourcesSync();
  const mainSource = sources.find((source) => source.name === 'iCloud') || sources[0];
  return mainSource?.id;
}

const defaultEventData = {
  title: 'App.js Conference',
  startDate: new Date(2019, 3, 4, 9), // 4th April 2019, 9:00, months are counted from 0
  endDate: new Date(2019, 3, 4, 10), // 4th April 2019, 12:00
  timeZone: 'CET',
  allDay: false,
  location: 'Qubus Hotel, Nadwiślańska 6, 30-527 Kraków, Poland',
  notes: 'The very first Expo & React Native conference in Europe',
  availability: Availability.BUSY,
} satisfies Partial<CalendarEvent>;

function createEventData(customArgs = {}) {
  return {
    ...defaultEventData,
    ...customArgs,
  };
}

async function createTestEvent(
  calendar: Calendar,
  customArgs: Partial<CalendarEvent> = {}
): Promise<CalendarEvent> {
  const eventData = createEventData(customArgs);
  return await calendar.createEvent(eventData);
}

async function fetchCreatedEvent(
  calendar: Calendar,
  startDate: Date,
  endDate: Date,
  eventId: string
) {
  const events = await calendar.listEvents(
    new Date(startDate.getTime() - 1000),
    new Date(endDate.getTime() + 1000)
  );
  const result = events.find((e) => e.id === eventId);
  return result;
}

const defaultAttendeeData = {
  email: 'test@test.com',
  name: 'Test Attendee',
  role: AttendeeRole.ATTENDEE,
  status: AttendeeStatus.ACCEPTED,
  type: AttendeeType.RESOURCE,
} satisfies Partial<CalendarAttendee>;

async function createTestReminder(
  calendar: Calendar,
  customArgs: Partial<CalendarReminder> = {}
): Promise<CalendarReminder> {
  const reminderData = createEventData(customArgs);
  return await calendar.createReminder(reminderData);
}

async function createTestAttendee(
  event: CalendarEvent,
  customArgs: Partial<CalendarAttendee> = {}
): Promise<CalendarAttendee> {
  const attendeeData = {
    ...defaultAttendeeData,
    ...customArgs,
  };
  return await event.createAttendee(attendeeData);
}

async function getReminderCalendar() {
  const calendars = await Calendar.getAll();
  const reminderCalendar = calendars.find((c) => c.entityType === EntityTypes.REMINDER);
  if (!reminderCalendar) {
    throw new Error('This device has no reminder calendar, so reminder specs cannot run.');
  }
  return reminderCalendar;
}

function reminderExists(reminders: CalendarReminder[], reminderId: string | undefined) {
  return reminderId !== undefined && reminders.some((r) => r.id === reminderId);
}

export async function test(t: JasmineInterface) {
  const shouldSkipTestsRequiringPermissions =
    await TestUtils.shouldSkipTestsRequiringPermissionsAsync();
  const describeWithPermissions = shouldSkipTestsRequiringPermissions ? t.xdescribe : t.describe;

  const shouldSkipUItest = true;
  const describeWithUiTest = shouldSkipUItest ? t.xdescribe : t.describe;

  function testCalendarShape(calendar: Calendar) {
    t.expect(calendar).withContext('calendar should be defined').toBeDefined();
    t.expect(typeof calendar.id)
      .withContext('calendar.id should be a string')
      .toBe('string');
    t.expect(typeof calendar.title)
      .withContext('calendar.title should be a string')
      .toBe('string');
    t.expect(typeof calendar.source)
      .withContext('calendar.source should be an object')
      .toBe('object');
    testCalendarSourceShape(calendar.source);

    if (calendar.color) {
      t.expect(typeof calendar.color)
        .withContext('calendar.color should be a string')
        .toBe('string');
    }

    t.expect(typeof calendar.allowsModifications)
      .withContext('calendar.allowsModifications should be a boolean')
      .toBe('boolean');

    t.expect(Array.isArray(calendar.allowedAvailabilities))
      .withContext('calendar.allowedAvailabilities should be an array')
      .toBe(true);
    calendar.allowedAvailabilities.forEach((availability) => {
      t.expect(Object.values(Availability))
        .withContext('calendar availability should be a valid Availability value')
        .toContain(availability);
    });

    if (Platform.OS === 'ios') {
      t.expect(typeof calendar.entityType)
        .withContext('calendar.entityType should be a string')
        .toBe('string');
      t.expect(Object.values(EntityTypes))
        .withContext('calendar.entityType should be a valid EntityType')
        .toContain(calendar.entityType);

      t.expect(typeof calendar.type)
        .withContext('calendar.type should be a string')
        .toBe('string');
      t.expect(Object.values(CalendarType))
        .withContext('calendar.type should be a valid CalendarType')
        .toContain(calendar.type);
    }
  }

  function testEventShape(event: CalendarEvent) {
    t.expect(event).withContext('event should be defined').toBeDefined();
    t.expect(typeof event.id)
      .withContext('event.id should be a string')
      .toBe('string');
    t.expect(typeof event.calendarId)
      .withContext('event.calendarId should be a string')
      .toBe('string');
    t.expect(typeof event.title)
      .withContext('event.title should be a string')
      .toBe('string');
    t.expect(typeof event.startDate)
      .withContext('event.startDate should be a string')
      .toBe('string');
    t.expect(typeof event.endDate)
      .withContext('event.endDate should be a string')
      .toBe('string');
    t.expect(typeof event.allDay)
      .withContext('event.allDay should be a boolean')
      .toBe('boolean');
    t.expect(typeof event.location)
      .withContext('event.location should be a string')
      .toBe('string');
    t.expect(typeof event.notes)
      .withContext('event.notes should be a string')
      .toBe('string');
    t.expect(Array.isArray(event.alarms)).withContext('event.alarms should be an array').toBe(true);
    event.recurrenceRule &&
      t
        .expect(typeof event.recurrenceRule)
        .withContext('event.recurrenceRule should be an object')
        .toBe('object');
    t.expect(Object.values(Availability))
      .withContext('event.availability should be a valid Availability value')
      .toContain(event.availability);
    event.timeZone &&
      t
        .expect(typeof event.timeZone)
        .withContext('event.timeZone should be a string')
        .toBe('string');

    if (Platform.OS === 'ios') {
      event.url &&
        t
          .expect(typeof event.url)
          .withContext('event.url should be a string')
          .toBe('string');
      t.expect(typeof event.creationDate)
        .withContext('event.creationDate should be a string')
        .toBe('string');
      t.expect(typeof event.lastModifiedDate)
        .withContext('event.lastModifiedDate should be a string')
        .toBe('string');
      t.expect(typeof event.originalStartDate)
        .withContext('event.originalStartDate should be a string')
        .toBe('string');
      t.expect(typeof event.isDetached)
        .withContext('event.isDetached should be a boolean')
        .toBe('boolean');
      t.expect(Object.values(EventStatus))
        .withContext('event.status should be a valid EventStatus')
        .toContain(event.status);

      if (event.organizer) {
        t.expect(typeof event.organizer)
          .withContext('event.organizer should be an object')
          .toBe('object');
        testAttendeeLikeShape(event.organizer);
      }
    }
  }

  function testCalendarSourceShape(source: Calendar['source']) {
    t.expect(source).withContext('source should be defined').toBeDefined();
    t.expect(typeof source.type)
      .withContext('source.type should be a string')
      .toBe('string');

    if (source.name !== null) {
      // source.name can be null if it refers to the local (unnamed) calendar.
      t.expect(typeof source.name)
        .withContext('source.name should be a string')
        .toBe('string');
    }

    if (Platform.OS === 'ios') {
      t.expect(typeof source.id)
        .withContext('source.id should be a string')
        .toBe('string');
    }
  }

  /**
   * Assertions shared by attendees and organizers. An organizer only ever
   * appears on iOS and carries no `id` or `email`, so the Android-only fields
   * live in `testAttendeeShape` instead.
   */
  function testAttendeeLikeShape(
    attendee: CalendarAttendee | NonNullable<CalendarEvent['organizer']>
  ) {
    t.expect(attendee).withContext('attendee should be defined').toBeDefined();
    t.expect(typeof attendee.name)
      .withContext('attendee.name should be a string')
      .toBe('string');
    t.expect(typeof attendee.role)
      .withContext('attendee.role should be a string')
      .toBe('string');
    t.expect(Object.values(AttendeeRole))
      .withContext('attendee.role should be a valid AttendeeRole')
      .toContain(attendee.role);
    t.expect(typeof attendee.status)
      .withContext('attendee.status should be a string')
      .toBe('string');
    t.expect(Object.values(AttendeeStatus))
      .withContext('attendee.status should be a valid AttendeeStatus')
      .toContain(attendee.status);
    t.expect(typeof attendee.type)
      .withContext('attendee.type should be a string')
      .toBe('string');
    t.expect(Object.values(AttendeeType))
      .withContext('attendee.type should be a valid AttendeeType')
      .toContain(attendee.type);

    if (Platform.OS === 'ios') {
      t.expect(typeof attendee.url)
        .withContext('attendee.url should be a string')
        .toBe('string');
      t.expect(typeof attendee.isCurrentUser)
        .withContext('attendee.isCurrentUser should be a boolean')
        .toBe('boolean');
    }
  }

  function testAttendeeShape(attendee: CalendarAttendee) {
    testAttendeeLikeShape(attendee);

    if (Platform.OS === 'android') {
      t.expect(typeof attendee.id)
        .withContext('attendee.id should be a string')
        .toBe('string');
      t.expect(typeof attendee.email)
        .withContext('attendee.email should be a string')
        .toBe('string');
    }
  }

  describeWithPermissions('Calendar@next', () => {
    t.describe('Global functions', () => {
      t.describe('Calendar.requestPermissions()', () => {
        t.it('requests for Calendar permissions', async () => {
          const results = await Calendar.requestPermissions();

          t.expect(results.granted).toBe(true);
          t.expect(results.status).toBe(PermissionStatus.GRANTED);
        });
      });

      if (Platform.OS === 'ios') {
        t.describe('requestReminderPermissions()', () => {
          t.it('requests for Reminder permissions', async () => {
            const results = await Calendar.requestRemindersPermissions();

            t.expect(results.granted).toBe(true);
            t.expect(results.status).toBe(PermissionStatus.GRANTED);
          });
        });
      }

      t.describe('Calendar.create()', () => {
        let calendar: Calendar;

        t.it('creates a calendar', async () => {
          calendar = await createTestCalendar();

          t.expect(calendar).toBeDefined();
          t.expect(typeof calendar.id).toBe('string');
          t.expect(calendar.title).toBe(defaultCalendarData.title);
          t.expect(calendar.color).toBe(defaultCalendarData.color);
          testCalendarShape(calendar);
        });

        t.it('cannot create a calendar without a title', async () => {
          let error: any;
          try {
            await createTestCalendar({ title: undefined });
          } catch (e) {
            error = e;
          }
          t.expect(error).toBeDefined();
        });

        t.afterEach(async () => {
          // Clean up only if the calendar was successfully created
          if (calendar?.title) {
            await calendar.delete();
          }
        });
      });

      t.describe('getCalendarsAsync()', () => {
        let calendar: Calendar;

        t.beforeAll(async () => {
          calendar = await createTestCalendar();
        });

        t.it('returns an array of calendars with correct shape', async () => {
          const calendars = await Calendar.getAll();

          t.expect(Array.isArray(calendars)).toBeTruthy();

          for (const calendar of calendars) {
            testCalendarShape(calendar);
          }
        });

        if (Platform.OS === 'ios') {
          t.it('returns an array of calendars for reminders', async () => {
            const calendars = await Calendar.getAll(EntityTypes.REMINDER);

            t.expect(Array.isArray(calendars)).toBeTruthy();

            for (const calendar of calendars) {
              t.expect(calendar.entityType).toBe(EntityTypes.REMINDER);
            }
          });
        }

        t.afterAll(async () => {
          await calendar.delete();
        });
      });

      t.describe('CalendarEvent.list()', () => {
        let calendar1: Calendar;
        let calendar2: Calendar;

        t.beforeEach(async () => {
          calendar1 = await createTestCalendar();
          calendar2 = await createTestCalendar();
        });

        t.it('returns an array of events', async () => {
          const events = await CalendarEvent.list(
            [calendar1.id, calendar2.id],
            new Date(2019, 3, 1),
            new Date(2019, 3, 29)
          );
          t.expect(Array.isArray(events)).toBe(true);
          t.expect(events.length).toBe(0);

          const event1 = await createTestEvent(calendar1);
          const event2 = await createTestEvent(calendar2);
          const updatedEvents = await CalendarEvent.list(
            [calendar1.id, calendar2.id],
            new Date(2019, 3, 1),
            new Date(2019, 3, 29)
          );

          t.expect(updatedEvents.length).toBe(2);
          t.expect(updatedEvents.map((e) => e.id)).toContain(event1.id);
          t.expect(updatedEvents.map((e) => e.id)).toContain(event2.id);

          const singleCalendarEvents = await CalendarEvent.list(
            [calendar1.id],
            new Date(2019, 3, 1),
            new Date(2019, 3, 29)
          );
          t.expect(singleCalendarEvents.length).toBe(1);
          t.expect(singleCalendarEvents[0].id).toBe(event1.id);
        });

        t.it(
          'returns an array of events when calendars are provided as Calendar objects',
          async () => {
            const event1 = await createTestEvent(calendar1);
            const event2 = await createTestEvent(calendar2);

            const events = await CalendarEvent.list(
              [calendar1, calendar2],
              new Date(2019, 3, 1),
              new Date(2019, 3, 29)
            );

            t.expect(events.length).toBe(2);
            t.expect(events.map((e) => e.id)).toContain(event1.id);
            t.expect(events.map((e) => e.id)).toContain(event2.id);
          }
        );

        t.afterEach(async () => {
          calendar1.delete();
          calendar2.delete();
        });
      });

      if (Platform.OS === 'ios') {
        t.describe('getDefaultCalendar()', () => {
          t.it('get default calendar', async () => {
            const calendar = Calendar.getDefaultSync();

            testCalendarShape(calendar);
          });
        });

        t.describe('getSourcesAsync()', () => {
          t.it('returns an array of sources', async () => {
            const sources = Calendar.getSourcesSync();

            t.expect(Array.isArray(sources)).toBe(true);
          });
        });
      }
    });

    describeWithUiTest('Calendar UI Integration', () => {
      let originalTimeout: number;
      const dontStartNewTask = {
        startNewActivityTask: false,
      };
      let calendar: Calendar;

      t.beforeEach(async () => {
        originalTimeout = t.jasmine.DEFAULT_TIMEOUT_INTERVAL;
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout * 10;
        calendar = await createTestCalendar();
      });

      t.it('creates an event via UI', async () => {
        const eventData = createEventData();
        await alertAndWaitForResponse('Please confirm the event creation dialog.');
        const result = await calendar.addEventWithForm({
          ...eventData,
          ...dontStartNewTask,
        });
        if (Platform.OS === 'ios') {
          t.expect(result.action).toBe(CalendarDialogResultActions.saved);
          t.expect(typeof result.id).toBe('string');
          const storedEvent = CalendarEvent.get(requireNotNull(result.id));

          t.expect(storedEvent).toEqual(
            t.jasmine.objectContaining({
              title: eventData.title,
              allDay: eventData.allDay,
              location: eventData.location,
              notes: eventData.notes,
            })
          );
        }
      });

      t.it('can preview an event', async () => {
        const event = await createTestEvent(calendar);
        await alertAndWaitForResponse(
          'Please verify event details are shown and close the dialog.'
        );
        const result = await event.openInCalendar({
          ...dontStartNewTask,
          allowsEditing: true,
          allowsCalendarPreview: true,
        });
        t.expect(result).toEqual({ action: CalendarDialogResultActions.done });
      });

      t.it('can edit an event', async () => {
        const event = await createTestEvent(calendar);
        await alertAndWaitForResponse('Please verify you can see the event and close the dialog.');
        const result = await event.editInCalendar(dontStartNewTask);
        t.expect(typeof result.action).toBe('string'); // done or canceled
        t.expect(result.id).toBe(null);
      });

      t.afterEach(async () => {
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
        await calendar.delete();
      });
    });

    t.describe('Calendar', () => {
      t.describe('Calendar.get()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('returns a calendar by its ID', async () => {
          const fetchedCalendar = await Calendar.get(calendar.id);
          t.expect(fetchedCalendar).toBeDefined();
          t.expect(fetchedCalendar).toEqual(calendar);
          testCalendarShape(fetchedCalendar);
        });

        t.it('throws an error when getting a non-existent calendar', async () => {
          try {
            await Calendar.get('non-existent-calendar-id');
          } catch (e) {
            t.expect(e).toBeDefined();
          }
        });

        t.it('retrieves a specific calendar by ID from the list of all calendars', async () => {
          const calendars = await Calendar.getAll();
          const fetchedCalendar = calendars.find((c) => c.id === calendar.id);
          t.expect(fetchedCalendar).toBeDefined();
          t.expect(fetchedCalendar?.id).toBe(calendar.id);
        });

        t.afterEach(async () => {
          await calendar.delete();
        });
      });

      t.describe('Calendar.update()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('updates a calendar', async () => {
          const newTitle = 'New test-suite calendar title!!!';
          const newColor = '#111111';
          await calendar.update({
            title: newTitle,
            color: newColor,
          });
          const updatedCalendar = await Calendar.get(calendar.id);

          t.expect(updatedCalendar.id).toBe(calendar.id);
          t.expect(updatedCalendar.color).toBe(newColor);
          t.expect(updatedCalendar.title).toBe(newTitle);
        });

        t.it('keeps other properties unchanged when updating title', async () => {
          const newTitle = 'New the coolest title ever';
          await calendar.update({
            title: newTitle,
          });
          t.expect(calendar.title).toBe(newTitle);
          t.expect(calendar.color).toBe(defaultCalendarData.color);
          if (Platform.OS === 'ios') {
            t.expect(calendar.entityType).toBe(defaultCalendarData.entityType);
          }
        });

        t.it('keeps other properties unchanged when updating color', async () => {
          const color = '#001A72';
          await calendar.update({
            color,
          });
          t.expect(calendar.color).toBe(color);
          t.expect(calendar.title).toBe(defaultCalendarData.title);
          if (Platform.OS === 'ios') {
            t.expect(calendar.entityType).toBe(defaultCalendarData.entityType);
          }
        });

        t.it('updates a calendar, and verifies the changes are persisted', async () => {
          const newTitle = 'New test-suite calendar title!!!';
          const newColor = '#111111';
          await calendar.update({
            title: newTitle,
            color: newColor,
          });

          const updatedCalendar = await Calendar.get(calendar.id);
          t.expect(updatedCalendar.id).toBe(calendar.id);
          t.expect(updatedCalendar.color).toBe(newColor);
          t.expect(updatedCalendar.title).toBe(newTitle);
        });

        t.it('throws an error when updating a non-existent calendar', async () => {
          try {
            const calendar = await Calendar.get('non-existent-calendar-id');
            await calendar.update({
              title: 'New title',
            });
          } catch (e) {
            t.expect(e).toBeDefined();
          }
        });

        t.afterEach(async () => {
          await calendar.delete();
        });
      });

      t.describe('await calendar.delete()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('deletes a calendar', async () => {
          const calendarId = calendar.id;
          await calendar.delete();

          const calendars = await Calendar.getAll();
          t.expect(calendars.findIndex((c) => c.id === calendarId)).toBe(-1);
        });

        t.it('preserves the calendar id after deletion', async () => {
          const calendarId = calendar.id;
          t.expect(calendarId).toBeTruthy();
          await calendar.delete();

          t.expect(calendar.title).toBeNull();
          t.expect(calendar.id).toBe(calendarId);
        });

        t.it('throws an error when deleting a non-existent calendar', async () => {
          await calendar.delete();
          t.expect(calendar.title).toBeNull();
          try {
            await calendar.delete();
          } catch (e) {
            t.expect(e).toBeDefined();
          }
        });

        t.afterEach(async () => {
          // Call only if not already deleted
          if (calendar?.title) {
            await calendar.delete();
          }
        });
      });

      t.describe('Calendar.createEvent()', () => {
        let calendar: Calendar;

        t.beforeAll(async () => {
          calendar = await createTestCalendar();
        });

        t.it('creates an event in the specific calendar', async () => {
          const event = await createTestEvent(calendar);

          t.expect(event).toBeDefined();
          t.expect(typeof event.id).toBe('string');
          t.expect(event.title).toBe(defaultEventData.title);
          t.expect(event.startDate).toBe(defaultEventData.startDate.toISOString());
          t.expect(event.endDate).toBe(defaultEventData.endDate.toISOString());
          t.expect(event.timeZone).toBe(defaultEventData.timeZone);
          t.expect(event.allDay).toBe(defaultEventData.allDay);
          t.expect(event.location).toBe(defaultEventData.location);
          t.expect(event.notes).toBe(defaultEventData.notes);
        });

        t.it('creates an event with a recurrence rule', async () => {
          const recurrenceRule = {
            endDate: new Date(2021, 3, 5).toISOString(),
            frequency: Frequency.DAILY,
            interval: 1,
          };
          const event = await createTestEvent(calendar, {
            recurrenceRule,
          });

          t.expect(event).toBeDefined();
          t.expect(typeof event.id).toBe('string');
          t.expect(event.recurrenceRule).not.toBeNull();
          t.expect(event.recurrenceRule?.frequency).toEqual(recurrenceRule.frequency);
          t.expect(event.recurrenceRule?.interval).toEqual(recurrenceRule.interval);
          t.expect(event.recurrenceRule?.endDate).toEqual(recurrenceRule.endDate);
        });

        if (Platform.OS === 'android') {
          t.it('creates an event with alarms', async () => {
            const event = await createTestEvent(calendar, {
              alarms: [{ relativeOffset: -60, method: AlarmMethod.ALARM }],
            });
            t.expect(event.alarms).toEqual([{ relativeOffset: -60, method: AlarmMethod.ALARM }]);
          });
        }

        if (Platform.OS === 'ios') {
          t.it('rejects when time zone is invalid', async () => {
            let error: unknown;
            try {
              await createTestEvent(calendar, { timeZone: '' });
            } catch (e) {
              error = e;
            }
            t.expect(error).toBeDefined();
          });
        }

        t.afterAll(async () => {
          await calendar.delete();
        });
      });

      if (Platform.OS === 'ios') {
        t.describe('Calendar.createReminder()', () => {
          let eventCalendar: Calendar;
          let reminderCalendar: Calendar;
          let reminder: CalendarReminder;

          t.beforeEach(async () => {
            eventCalendar = await createTestCalendar();
            reminderCalendar = await getReminderCalendar();
          });

          t.it('fails to create a reminder in the event calendar', async () => {
            let error: any;
            try {
              await createTestReminder(eventCalendar);
            } catch (e) {
              error = e;
            }
            t.expect(error).toBeDefined();
          });

          t.it('reminder calendar exists', async () => {
            t.expect(reminderCalendar).toBeDefined();
            t.expect(reminderCalendar.entityType).toBe(EntityTypes.REMINDER);
          });

          t.it('creates a reminder in the reminder calendar', async () => {
            reminder = await createTestReminder(reminderCalendar);
            t.expect(reminder).toBeDefined();
            t.expect(typeof reminder.id).toBe('string');
            t.expect(reminder.calendarId).toBe(reminderCalendar.id);
            t.expect(reminder.title).toBe(defaultEventData.title);
            t.expect(reminder.startDate).toBe(defaultEventData.startDate.toISOString());
            t.expect(reminder.notes).toBe(defaultEventData.notes);
          });

          t.it('creates a reminder with dueDate', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              dueDate: new Date(2025, 1, 1),
            });
            t.expect(reminder.dueDate).toBe(new Date(2025, 1, 1).toISOString());
          });

          t.afterEach(async () => {
            eventCalendar.delete();
            reminder?.delete();
          });
        });

        t.describe('Calendar.listReminders()', () => {
          let reminderCalendar: Calendar;
          let reminder: CalendarReminder;

          t.beforeEach(async () => {
            reminderCalendar = await getReminderCalendar();
            reminder = await createTestReminder(reminderCalendar, {
              startDate: new Date(2025, 0, 2, 6),
              dueDate: new Date(2025, 0, 2, 9),
            });
          });

          t.it('lists created reminders', async () => {
            const reminders = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3)
            );

            t.expect(reminderExists(reminders, reminder.id)).toBe(true);
          });

          t.it('lists reminders with incomplete status', async () => {
            const preRemindersIncomplete = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3),
              ReminderStatus.INCOMPLETE
            );
            t.expect(reminderExists(preRemindersIncomplete, reminder.id)).toBe(true);
            const preRemindersComplete = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              null,
              ReminderStatus.COMPLETED
            );
            t.expect(reminderExists(preRemindersComplete, reminder.id)).toBe(false);
            const preAllReminders = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3)
            );
            t.expect(reminderExists(preAllReminders, reminder.id)).toBe(true);
          });

          t.it('lists reminders with completed status', async () => {
            await reminder.update({
              completionDate: new Date(2025, 0, 2, 10),
            });

            const remindersIncomplete = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3),
              ReminderStatus.INCOMPLETE
            );
            t.expect(reminderExists(remindersIncomplete, reminder.id)).toBe(false);
            const remindersComplete = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3),
              ReminderStatus.COMPLETED
            );
            t.expect(reminderExists(remindersComplete, reminder.id)).toBe(true);
            const allReminders = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3)
            );
            t.expect(reminderExists(allReminders, reminder.id)).toBe(true);
          });

          t.it('does not list reminders completed outside of the date range', async () => {
            await reminder.update({
              completionDate: new Date(2025, 0, 5),
            });
            const reminders = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3),
              ReminderStatus.COMPLETED
            );
            t.expect(reminderExists(reminders, reminder.id)).toBe(false);
          });

          t.afterEach(async () => {
            if (reminder?.title) {
              await reminder.delete();
            }
          });
        });
      }

      t.describe('Calendar.listEvents()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('resolves to an array with an event of the correct shape', async () => {
          const event = await createTestEvent(calendar);
          const events = await calendar.listEvents(new Date(2019, 3, 1), new Date(2019, 3, 29));

          t.expect(Array.isArray(events)).toBe(true);
          t.expect(events.length).toBe(1);
          t.expect(events[0].id).toBe(event.id);
          testEventShape(events[0]);
        });

        t.it('returns a list of events', async () => {
          const event = await createTestEvent(calendar);
          const events = await calendar.listEvents(new Date(2019, 3, 1), new Date(2019, 3, 29));
          t.expect(Array.isArray(events)).toBe(true);
          t.expect(events.length).toBe(1);
          t.expect(events[0].id).toBe(event.id);
          testEventShape(events[0]);
        });

        t.it('modifies a listed event', async () => {
          await createTestEvent(calendar);
          const events = await calendar.listEvents(new Date(2019, 3, 1), new Date(2019, 3, 29));
          const newTitle = `New title + ${new Date().toISOString()}`;
          const startDate = new Date(2019, 3, 2);
          const endDate = new Date(2019, 3, 3);
          await events[0].update({
            title: newTitle,
            startDate,
            endDate,
          });
          t.expect(events[0].title).toBe(newTitle);
          t.expect(events[0].startDate).toBe(startDate.toISOString());
        });

        t.it('returns a list of recurring events', async () => {
          await createTestEvent(calendar, {
            recurrenceRule: {
              frequency: Frequency.DAILY,
            },
          });

          // Get daily events on 4 days: 4th, 5th, 6th, 7th.
          const events = await calendar.listEvents(new Date(2019, 3, 4), new Date(2019, 3, 8));
          t.expect(Array.isArray(events)).toBe(true);
          t.expect(events.length).toBe(4);
        });

        t.afterEach(async () => {
          await calendar.delete();
        });
      });
    });

    t.describe('Event', () => {
      t.describe('Event.get()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('gets an event by id', async () => {
          const event = await createTestEvent(calendar);
          const fetchedEvent = await CalendarEvent.get(event.id);
          t.expect(fetchedEvent).toEqual(event);
          testEventShape(fetchedEvent);
        });

        t.it('throws an error when getting a non-existent event', async () => {
          let error;

          try {
            await CalendarEvent.get('non-existent-event-id');
          } catch (e) {
            error = e;
          }
          t.expect(error).toBeDefined();
        });

        t.it('returns a modified event', async () => {
          const event = await createTestEvent(calendar);
          await event.update({
            title: 'New title',
            location: 'New location',
          });

          const event2 = await CalendarEvent.get(event.id);
          t.expect(event2).toBeDefined();
          t.expect(event2.title).toBe('New title');
          t.expect(event2.location).toBe('New location');
        });

        t.afterEach(async () => {
          await calendar.delete();
        });
      });

      t.describe('Event.update()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('updates the event title', async () => {
          const event = await createTestEvent(calendar);
          const newTitle = 'New title + ' + new Date().toISOString();
          await event.update({
            title: newTitle,
          });

          t.expect(event.title).toBe(newTitle);
        });

        t.it('updates an event', async () => {
          const event = await createTestEvent(calendar);
          const updatedData = {
            location: 'New location ' + new Date().toISOString(),
            url: 'https://swmansion.com',
            notes: 'New notes ' + new Date().toISOString(),
          };

          await event.update(updatedData);

          t.expect(event).toBeDefined();
          t.expect(event.location).toBe(updatedData.location);
          if (Platform.OS === 'ios') {
            t.expect(event.url).toBe(updatedData.url);
          }
          t.expect(event.notes).toBe(updatedData.notes);
        });

        t.it('updates an event with a date string', async () => {
          const event = await createTestEvent(calendar);
          const startDate = new Date(2022, 2, 3);
          const endDate = new Date(2022, 5, 6);

          await event.update({
            startDate,
            endDate,
          });
          t.expect(event).toBeDefined();
          t.expect(event.startDate).toBe(startDate.toISOString());
          t.expect(event.endDate).toBe(endDate.toISOString());
        });

        t.it('updates an event with Date objects', async () => {
          const event = await createTestEvent(calendar);
          const startDate = new Date(2022, 2, 3);
          const endDate = new Date(2022, 5, 6);

          await event.update({
            startDate,
            endDate,
          });

          t.expect(event).toBeDefined();
          t.expect(event.startDate).toBe(startDate.toISOString());
          t.expect(event.endDate).toBe(endDate.toISOString());
        });

        t.it('updates an event and verifies it appears in the correct date range', async () => {
          const event = await createTestEvent(calendar);
          const newTitle = 'I am an updated event + ' + new Date().toISOString();
          const newStartDate = new Date(2023, 2, 3);
          const newEndDate = new Date(2023, 2, 4);

          const initialFetchedEvents = await calendar.listEvents(
            new Date(2023, 2, 2),
            new Date(2023, 2, 5)
          );
          t.expect(initialFetchedEvents.length).toBe(0);

          await event.update({
            title: newTitle,
            startDate: newStartDate,
            endDate: newEndDate,
          });

          const fetchedEvents = await calendar.listEvents(
            new Date(2023, 2, 2),
            new Date(2023, 2, 5)
          );

          t.expect(fetchedEvents.length).toBe(1);
          t.expect(fetchedEvents[0].id).toBe(event.id);
          t.expect(fetchedEvents[0].title).toBe(newTitle);
          t.expect(fetchedEvents[0].startDate).toBe(newStartDate.toISOString());
          t.expect(fetchedEvents[0].endDate).toBe(newEndDate.toISOString());
        });

        t.it('keeps other properties unchanged when updating title', async () => {
          const event = await createTestEvent(calendar);
          const updatedData = {
            title: 'New title ' + new Date().toISOString(),
          } satisfies Partial<CalendarEvent>;
          await event.update(updatedData);

          t.expect(event.title).toBe(updatedData.title);
          t.expect(event.location).toBe(defaultEventData.location);
          t.expect(event.notes).toBe(defaultEventData.notes);
          t.expect(event.startDate).toBe(defaultEventData.startDate.toISOString());
          t.expect(event.endDate).toBe(defaultEventData.endDate.toISOString());
          if (Platform.OS === 'ios') {
            t.expect(event.creationDate).toBeDefined();
            t.expect(event.lastModifiedDate).toBeDefined();
          }
        });

        t.it('keeps other properties unchanged when updating location', async () => {
          const event = await createTestEvent(calendar);
          const updatedData = {
            location: 'New location ' + new Date().toISOString(),
          } satisfies Partial<CalendarEvent>;
          await event.update(updatedData);

          t.expect(event.location).toBe(updatedData.location);
          t.expect(event.title).toBe(defaultEventData.title);
          t.expect(event.notes).toBe(defaultEventData.notes);
          t.expect(event.startDate).toBe(defaultEventData.startDate.toISOString());
          t.expect(event.endDate).toBe(defaultEventData.endDate.toISOString());
          if (Platform.OS === 'ios') {
            t.expect(event.creationDate).toBeDefined();
            t.expect(event.lastModifiedDate).toBeDefined();
          }
        });

        t.it('clears a field when set to null', async () => {
          const event = await createTestEvent(calendar);
          await event.update({
            location: null,
          });
          t.expect(event.title).toBe(defaultEventData.title);
          t.expect(event.location).toBeNull();
          t.expect(event.notes).toBe(defaultEventData.notes);
          t.expect(event.startDate).toBe(defaultEventData.startDate.toISOString());
          t.expect(event.endDate).toBe(defaultEventData.endDate.toISOString());
          if (Platform.OS === 'ios') {
            t.expect(event.creationDate).toBeDefined();
            t.expect(event.lastModifiedDate).toBeDefined();
          }
        });

        t.it('clears a field and sets it to a new value', async () => {
          const event = await createTestEvent(calendar);
          await event.update({
            location: null,
          });
          t.expect(event.location).toBeNull();

          const newLocation = `New location ${new Date().toISOString()}`;
          await event.update({
            location: newLocation,
          });
          t.expect(event.location).toBe(newLocation);
        });

        t.it('updates an event and verifies it is stored correctly', async () => {
          const event = await createTestEvent(calendar);

          const updatedData = {
            title: 'Updated title',
            location: 'Updated location',
            notes: 'Updated notes',
            url: 'https://swmansion.com',
            alarms: [{ relativeOffset: -60, method: AlarmMethod.ALARM }],
            startDate: new Date(2023, 2, 3),
            endDate: new Date(2023, 2, 4),
            timeZone: 'Europe/Warsaw',
            endTimeZone: 'Europe/Warsaw',
            accessLevel: EventAccessLevel.PUBLIC,
            guestsCanModify: true,
            guestsCanInviteOthers: true,
          } satisfies Partial<CalendarEvent>;

          await event.update(updatedData);

          // Force fetch the event from the device database
          const fetchedEvents = await calendar.listEvents(
            new Date(2023, 2, 1),
            new Date(2023, 2, 5)
          );

          const fetchedEvent = fetchedEvents.find((e) => e.id === event.id);

          t.expect(fetchedEvent).toBeDefined();
          t.expect(fetchedEvent?.id).toBe(event.id);
          t.expect(fetchedEvent?.title).toBe(updatedData.title);
          t.expect(fetchedEvent?.startDate).toBe(updatedData.startDate.toISOString());
          t.expect(fetchedEvent?.endDate).toBe(updatedData.endDate.toISOString());
          t.expect(fetchedEvent?.location).toBe(updatedData.location);
          t.expect(fetchedEvent?.notes).toBe(updatedData.notes);
          t.expect(fetchedEvent?.timeZone).toBe(updatedData.timeZone);

          if (Platform.OS === 'ios') {
            t.expect(fetchedEvent?.url).toBe(updatedData.url);
          }

          if (Platform.OS === 'android') {
            t.expect(fetchedEvent?.endTimeZone).toBe(updatedData.endTimeZone);
            t.expect(fetchedEvent?.accessLevel).toBe(updatedData.accessLevel);
            t.expect(fetchedEvent?.guestsCanModify).toBe(updatedData.guestsCanModify);
            t.expect(fetchedEvent?.guestsCanInviteOthers).toBe(updatedData.guestsCanInviteOthers);
          }
        });

        // Updating with `instanceStartDate` is not supported on Android
        if (Platform.OS === 'ios') {
          t.it('handles detached events', async () => {
            const event = await createTestEvent(calendar, {
              recurrenceRule: {
                frequency: Frequency.DAILY,
              },
            });

            const occurrence = event.getOccurrenceSync({
              instanceStartDate: new Date(2020, 3, 5, 9),
            });

            t.expect(occurrence.isDetached).toBe(false);

            const title = 'Detached event ' + new Date().toISOString();

            await occurrence.update({
              title,
            });

            t.expect(occurrence.title).toBe(title);
            t.expect(occurrence.recurrenceRule).toBeNull();
            t.expect(occurrence.isDetached).toBe(true);
            t.expect(occurrence.startDate).toBe(new Date(2020, 3, 5, 9).toISOString());
            t.expect(occurrence.endDate).toBe(new Date(2020, 3, 5, 10).toISOString());
          });

          t.it('updates future occurrences in a recurring event', async () => {
            const event = await createTestEvent(calendar, {
              recurrenceRule: {
                frequency: Frequency.DAILY,
              },
            });

            const initialEvents = await calendar.listEvents(
              new Date(2020, 3, 4),
              new Date(2020, 3, 8)
            );
            t.expect(initialEvents.length).toBe(4);

            const occurrence = event.getOccurrenceSync({
              futureEvents: true,
              instanceStartDate: new Date(2020, 3, 6, 9),
            });

            // Update all events after the occurrence
            const newTitle = 'Updated title';
            await occurrence.update({
              title: newTitle,
            });

            const fetchedEvents = await calendar.listEvents(
              new Date(2020, 3, 4),
              new Date(2020, 3, 8)
            );

            t.expect(fetchedEvents.length).toBe(4);
            t.expect(fetchedEvents[0].title).toBe(defaultEventData.title);
            t.expect(fetchedEvents[1].title).toBe(defaultEventData.title);
            t.expect(fetchedEvents[2].title).toBe(newTitle);
            t.expect(fetchedEvents[3].title).toBe(newTitle);
          });
        }

        t.it('updates a recurrence rule with occurrence', async () => {
          const event = await createTestEvent(calendar);

          const newRecurrenceRule = {
            frequency: Frequency.WEEKLY,
            interval: 1,
            occurrence: 3,
          };

          await event.update({
            recurrenceRule: newRecurrenceRule,
          });

          t.expect(event.recurrenceRule?.frequency).toEqual(newRecurrenceRule.frequency);
          t.expect(event.recurrenceRule?.interval).toEqual(newRecurrenceRule.interval);
          t.expect(event.recurrenceRule?.occurrence).toEqual(newRecurrenceRule.occurrence);
          t.expect(event.recurrenceRule?.endDate).toBeNull();
        });

        t.it('updates a recurrence rule with endDate', async () => {
          const event = await createTestEvent(calendar);

          const newRecurrenceRule = {
            frequency: Frequency.WEEKLY,
            interval: 1,
            endDate: new Date(2021, 6, 5).toISOString(),
          };

          await event.update({
            recurrenceRule: newRecurrenceRule,
          });

          t.expect(event.recurrenceRule?.frequency).toEqual(newRecurrenceRule.frequency);
          t.expect(event.recurrenceRule?.interval).toEqual(newRecurrenceRule.interval);
          t.expect(event.recurrenceRule?.endDate).toEqual(newRecurrenceRule.endDate);
          t.expect(event.recurrenceRule?.occurrence).toBeNull();
        });

        t.it('endDate takes precedence over occurrence', async () => {
          const event = await createTestEvent(calendar);

          const newRecurrenceRule = {
            frequency: Frequency.WEEKLY,
            interval: 1,
            endDate: new Date(2021, 6, 5).toISOString(),
            occurrence: 3,
          };

          await event.update({
            recurrenceRule: newRecurrenceRule,
          });

          t.expect(event.recurrenceRule?.frequency).toEqual(newRecurrenceRule.frequency);
          t.expect(event.recurrenceRule?.interval).toEqual(newRecurrenceRule.interval);
          t.expect(event.recurrenceRule?.endDate).toEqual(newRecurrenceRule.endDate);
          // The endDate takes precedence over the occurrence
          t.expect(event.recurrenceRule?.occurrence).toBeNull();
        });

        t.it('updates the all day property', async () => {
          const event = await createTestEvent(calendar);
          t.expect(event.allDay).toBe(false);
          await event.update({
            allDay: true,
          });
          t.expect(event.allDay).toBe(true);
        });

        t.it('updates timeZone', async () => {
          const event = await createTestEvent(calendar);
          t.expect(event.timeZone).toBe(defaultEventData.timeZone);
          await event.update({
            timeZone: 'America/New_York',
          });
          t.expect(event.timeZone).toBe('America/New_York');
          await event.update({
            timeZone: 'Europe/Warsaw',
          });
          t.expect(event.timeZone).toBe('Europe/Warsaw');
        });

        t.it('clears multiple fields when set to null', async () => {
          const event = await createTestEvent(calendar);
          await event.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            notes: null,
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            url: null,
          });
          t.expect(event.title).toBe(defaultEventData.title);
          t.expect(event.notes).toBeNull();
          if (Platform.OS === 'ios') {
            t.expect(event.url).toBeNull();
          }
          t.expect(event.startDate).toBe(defaultEventData.startDate.toISOString());
          t.expect(event.endDate).toBe(defaultEventData.endDate.toISOString());
        });

        t.it('clears alarms when set to null', async () => {
          const event = await createTestEvent(calendar, {
            alarms: [{ relativeOffset: -60 }],
          });
          t.expect(event.alarms.length).toBe(1);
          t.expect(event.alarms[0].relativeOffset).toEqual(-60);
          await event.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            alarms: null,
          });

          const fetchedEvent = await fetchCreatedEvent(
            calendar,
            defaultEventData.startDate,
            defaultEventData.endDate,
            event.id
          );
          t.expect(fetchedEvent?.alarms).toEqual([]);
        });

        t.it('clears a recurrence rule when set to null', async () => {
          const event = await createTestEvent(calendar, {
            recurrenceRule: {
              frequency: Frequency.DAILY,
              interval: 1,
              occurrence: 3,
            },
          });
          t.expect(event.recurrenceRule).toBeDefined();
          t.expect(event.recurrenceRule?.frequency).toBe(Frequency.DAILY);
          await event.update({
            recurrenceRule: null,
          });
          const fetchedEvent = await fetchCreatedEvent(
            calendar,
            defaultEventData.startDate,
            defaultEventData.endDate,
            event.id
          );
          t.expect(fetchedEvent?.recurrenceRule).toBeNull();
          t.expect(fetchedEvent?.title).toBe(defaultEventData.title);
        });

        t.it('distinguishes between null and undefined values', async () => {
          const event = await createTestEvent(calendar);
          const originalNotes = event.notes;

          // Update with undefined values (should be ignored)
          await event.update({
            title: 'Updated Title',
            notes: undefined,
          });

          t.expect(event.title).toBe('Updated Title');
          t.expect(event.notes).toBe(originalNotes); // Should remain unchanged

          // Update with null values (should clear fields)
          await event.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            notes: null,
          });

          t.expect(event.title).toBe('Updated Title'); // Should remain from previous update
          t.expect(event.notes).toBeNull(); // Should be cleared
        });

        t.afterEach(async () => {
          await calendar.delete();
        });
      });

      if (Platform.OS === 'ios') {
        t.describe('Event.getOccurrenceSync()', () => {
          let calendar: Calendar;

          t.beforeEach(async () => {
            calendar = await createTestCalendar();
          });

          t.it('returns an instance of a recurring event', async () => {
            const recurringEvent = await createTestEvent(calendar, {
              recurrenceRule: {
                frequency: Frequency.DAILY,
              },
            });

            const instanceStartDate = new Date(2020, 5, 6, 9);

            const occurrence = recurringEvent.getOccurrenceSync({
              instanceStartDate,
            });

            t.expect(occurrence).toBeDefined();
            t.expect(occurrence.id).toBe(recurringEvent.id);
            t.expect(occurrence.title).toBe(recurringEvent.title);
            t.expect(occurrence.startDate).toBe(new Date(2020, 5, 6, 9).toISOString());
            t.expect(occurrence.endDate).toBe(new Date(2020, 5, 6, 10).toISOString());
          });

          t.afterEach(async () => {
            await calendar.delete();
          });
        });
      }

      t.describe('Event.delete()', () => {
        let calendar: Calendar;

        t.beforeEach(async () => {
          calendar = await createTestCalendar();
        });

        t.it('deletes an event', async () => {
          const event = await createTestEvent(calendar);
          await event.delete();
          let error: any;

          try {
            await CalendarEvent.get(event.id);
          } catch (e) {
            error = e;
          }
          t.expect(error?.code).toBe('ERR_EVENT_NOT_FOUND');
        });

        t.it('preserves the event id after deletion', async () => {
          const event = await createTestEvent(calendar);
          const eventId = event.id;
          t.expect(eventId).toBeTruthy();
          await event.delete();

          t.expect(event.title).toBeNull();
          t.expect(event.id).toBe(eventId);
        });

        t.it('deletes an event and verifies it is deleted', async () => {
          const event = await createTestEvent(calendar);
          await event.delete();
          t.expect(event.title).toBeNull();
          t.expect(event.location).toBeNull();
          t.expect(event.notes).toBeNull();
          t.expect(event.alarms).toBeNull();
          t.expect(event.recurrenceRule).toBeNull();
          t.expect(event.startDate).toBeNull();
          t.expect(event.endDate).toBeNull();
        });

        t.it('deletes a recurring event', async () => {
          const recurringEvent = await createTestEvent(calendar, {
            recurrenceRule: {
              frequency: Frequency.DAILY,
            },
          });

          const eventsBeforeDelete = await calendar.listEvents(
            new Date(2019, 3, 4),
            new Date(2019, 3, 8)
          );
          t.expect(Array.isArray(eventsBeforeDelete)).toBe(true);
          t.expect(eventsBeforeDelete.length).toBe(4);

          const occurrence = recurringEvent.getOccurrenceSync({ futureEvents: true });
          await occurrence.delete();

          const eventsAfterDelete = await calendar.listEvents(
            new Date(2019, 3, 4),
            new Date(2019, 3, 8)
          );

          t.expect(Array.isArray(eventsAfterDelete)).toBe(true);
          t.expect(eventsAfterDelete.length).toBe(0);
        });

        if (Platform.OS === 'ios') {
          t.it('deletes an instance of a recurring event', async () => {
            const recurringEvent = await createTestEvent(calendar, {
              recurrenceRule: {
                frequency: Frequency.DAILY,
              },
            });

            const eventsBeforeDelete = await calendar.listEvents(
              new Date(2019, 3, 4),
              new Date(2019, 3, 8)
            );
            t.expect(Array.isArray(eventsBeforeDelete)).toBe(true);
            t.expect(eventsBeforeDelete.length).toBe(4);

            const occurrence = recurringEvent.getOccurrenceSync({
              instanceStartDate: new Date(2019, 3, 5, 9),
            });
            occurrence.delete();

            const eventsAfterDelete = await calendar.listEvents(
              new Date(2019, 3, 4),
              new Date(2019, 3, 8)
            );

            t.expect(Array.isArray(eventsAfterDelete)).toBe(true);
            t.expect(eventsAfterDelete.length).toBe(3);
            t.expect(eventsAfterDelete.map((e) => e.startDate)).toEqual([
              new Date(2019, 3, 4, 9).toISOString(),
              // 5th April is deleted
              new Date(2019, 3, 6, 9).toISOString(),
              new Date(2019, 3, 7, 9).toISOString(),
            ]);
          });

          t.it(
            'deletes a single occurrence of a recurring event via the occurrence instance',
            async () => {
              const recurringEvent = await createTestEvent(calendar, {
                recurrenceRule: {
                  frequency: Frequency.DAILY,
                },
              });

              const eventsBeforeDelete = await calendar.listEvents(
                new Date(2019, 3, 4),
                new Date(2019, 3, 8)
              );
              t.expect(Array.isArray(eventsBeforeDelete)).toBe(true);
              t.expect(eventsBeforeDelete.length).toBe(4);

              const occurrence = recurringEvent.getOccurrenceSync({
                instanceStartDate: new Date(2019, 3, 5, 9),
              });
              occurrence.delete();

              const eventsAfterDelete = await calendar.listEvents(
                new Date(2019, 3, 4),
                new Date(2019, 3, 8)
              );

              t.expect(Array.isArray(eventsAfterDelete)).toBe(true);
              t.expect(eventsAfterDelete.length).toBe(3);
              t.expect(eventsAfterDelete.map((e) => e.startDate)).toEqual([
                new Date(2019, 3, 4, 9).toISOString(),
                // 5th April is deleted
                new Date(2019, 3, 6, 9).toISOString(),
                new Date(2019, 3, 7, 9).toISOString(),
              ]);
            }
          );

          t.it(
            'deletes all future occurrences of a recurring event from a given instance',
            async () => {
              const recurringEvent = await createTestEvent(calendar, {
                recurrenceRule: {
                  frequency: Frequency.DAILY,
                },
              });

              const eventsBeforeDelete = await calendar.listEvents(
                new Date(2019, 3, 4),
                new Date(2019, 3, 8)
              );
              t.expect(Array.isArray(eventsBeforeDelete)).toBe(true);
              t.expect(eventsBeforeDelete.length).toBe(4);

              const occurrence = recurringEvent.getOccurrenceSync({
                instanceStartDate: new Date(2019, 3, 5, 9),
                futureEvents: true,
              });
              occurrence.delete();

              const eventsAfterDelete = await calendar.listEvents(
                new Date(2019, 3, 4),
                new Date(2019, 3, 8)
              );

              t.expect(Array.isArray(eventsAfterDelete)).toBe(true);
              t.expect(eventsAfterDelete.length).toBe(1);
              t.expect(eventsAfterDelete.map((e) => e.startDate)).toEqual([
                new Date(2019, 3, 4, 9).toISOString(),
                // 5th, 6th and 7th April is deleted
              ]);
            }
          );
        }

        t.it('throws an error when deleting a non-existent event', async () => {
          const event = await createTestEvent(calendar);
          await event.delete();
          t.expect(event.title).toBeNull();
          try {
            await event.delete();
          } catch (e) {
            t.expect(e).toBeDefined();
          }
        });

        t.afterEach(async () => {
          await calendar.delete();
        });
      });

      t.describe('Event.getAttendeesAsync()', () => {
        let calendar: Calendar;
        let event: CalendarEvent;

        t.beforeAll(async () => {
          calendar = await createTestCalendar();
          event = await createTestEvent(calendar);
        });

        t.it('lists attendees', async () => {
          const attendees = await event.getAttendees();
          t.expect(Array.isArray(attendees)).toBe(true);
          t.expect(attendees.length).toBe(0);
        });

        t.it('lists attendees for a recurring event', async () => {
          const recurringEvent = await createTestEvent(calendar, {
            recurrenceRule: {
              frequency: Frequency.DAILY,
            },
          });
          const attendees = await recurringEvent.getAttendees();
          t.expect(Array.isArray(attendees)).toBe(true);
          t.expect(attendees.length).toBe(0);
        });

        t.afterAll(async () => {
          await calendar.delete();
        });
      });
    });

    if (Platform.OS === 'ios') {
      t.describe('Reminder', () => {
        t.describe('Reminder.get()', () => {
          let calendar: Calendar;
          let reminder: CalendarReminder;

          t.beforeEach(async () => {
            calendar = await getReminderCalendar();
            reminder = await createTestReminder(calendar);
          });

          t.it('returns a reminder by its ID', async () => {
            const fetchedReminder = await CalendarReminder.get(requireNotNull(reminder.id));
            t.expect(fetchedReminder).toBeDefined();
            t.expect(fetchedReminder).toEqual(reminder);
          });

          t.it('throws an error when getting a non-existent reminder', async () => {
            try {
              await CalendarReminder.get('non-existent-reminder-id');
            } catch (e) {
              t.expect(e).toBeDefined();
            }
          });

          t.it('returns a modified reminder', async () => {
            await reminder.update({
              title: 'New title',
            });

            const fetchedReminder = await CalendarReminder.get(requireNotNull(reminder.id));
            t.expect(fetchedReminder).toBeDefined();
            t.expect(fetchedReminder.title).toBe('New title');
          });

          t.it('supports all-day reminders', async () => {
            const allDayReminder = await createTestReminder(calendar, {
              allDay: true,
            });
            t.expect(allDayReminder.allDay).toBe(true);
            t.expect(allDayReminder.dueDate).toBeNull();
          });

          t.afterEach(async () => {
            await reminder.delete();
          });
        });

        t.describe('Reminder.update()', () => {
          let eventCalendar: Calendar;
          let reminderCalendar: Calendar;
          let reminder: CalendarReminder;

          t.beforeEach(async () => {
            eventCalendar = await createTestCalendar();
            reminderCalendar = await getReminderCalendar();
          });

          t.it('updates a reminder', async () => {
            reminder = await createTestReminder(reminderCalendar);

            const updatedData: Partial<CalendarReminder> = {
              title: `New title ${new Date().toISOString()}`,
              location: `New location ${new Date().toISOString()}`,
              url: 'https://swmansion.com',
              notes: `New notes ${new Date().toISOString()}`,
              dueDate: new Date(2025, 1, 1).toISOString(),
            };
            await reminder.update(updatedData);

            t.expect(reminder.title).toBe(updatedData.title);
            // TODO: Fix - for some reason, the location is not being updated.
            // t.expect(reminder.location).toBe(updatedData.location);
            t.expect(reminder.url).toBe(updatedData.url);
            t.expect(reminder.notes).toBe(updatedData.notes);
            t.expect(reminder.dueDate).toBe(updatedData.dueDate);

            t.expect(reminder.creationDate).toBeDefined();
            t.expect(reminder.lastModifiedDate).toBeDefined();
          });

          t.it('updates the listed reminder', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              dueDate: new Date(2025, 0, 2),
            });
            const reminders = await reminderCalendar.listReminders(
              new Date(2025, 0, 1),
              new Date(2025, 0, 3)
            );

            const found = reminders.find((r) => r.id === reminder.id);
            t.expect(found).toBeDefined();

            const newTitle = `New title ${new Date().toISOString()}`;
            await requireNotNull(found).update({
              title: newTitle,
              dueDate: new Date(2025, 0, 5),
            });

            t.expect(found?.title).toBe(newTitle);
            t.expect(found?.dueDate).toBe(new Date(2025, 0, 5).toISOString());
          });

          t.it('marks a reminder as completed', async () => {
            reminder = await createTestReminder(reminderCalendar);
            t.expect(reminder.completed).toBe(false);

            await reminder.update({
              completed: true,
            });
            t.expect(reminder.completed).toBe(true);
            t.expect(reminder.completionDate).toBeDefined();

            await reminder.update({
              completed: false,
            });
            t.expect(reminder.completed).toBe(false);
          });

          t.it('supports alarms', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              alarms: [
                {
                  relativeOffset: -60,
                },
              ],
            });
            t.expect(reminder.alarms).toEqual([
              {
                relativeOffset: -60,
              },
            ]);
          });

          t.it('supports alarms with absolute dates', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              alarms: [
                {
                  absoluteDate: new Date(2025, 0, 1, 12, 0, 0).toISOString(),
                },
              ],
            });
            t.expect(reminder.alarms).toEqual([
              {
                absoluteDate: new Date(2025, 0, 1, 12, 0, 0).toISOString(),
                relativeOffset: 0,
              },
            ]);
          });

          t.it('clears multiple fields when set to null', async () => {
            const url = 'https://example.com';
            reminder = await createTestReminder(reminderCalendar, {
              url,
            });

            t.expect(reminder.notes).toBe(defaultEventData.notes);
            t.expect(reminder.url).toBe(url);

            await reminder.update({
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              notes: null,
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              url: null,
            });

            t.expect(reminder.title).toBe(defaultEventData.title);
            t.expect(reminder.notes).toBe('');
            t.expect(reminder.url).toBeNull();
          });

          t.it('clears alarms when set to null', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              alarms: [{ relativeOffset: -60 }],
            });
            t.expect(reminder.alarms).toEqual([{ relativeOffset: -60 }]);

            await reminder.update({
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              alarms: null,
            });
            t.expect(reminder.alarms).toBeNull();
            t.expect(reminder.title).toBe(defaultEventData.title);
          });

          t.it('clears recurrenceRule when set to null', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              recurrenceRule: {
                frequency: Frequency.WEEKLY,
                interval: 1,
              },
              dueDate: new Date(2025, 0, 2),
            });
            t.expect(reminder.recurrenceRule).toBeDefined();
            t.expect(reminder.recurrenceRule?.frequency).toBe(Frequency.WEEKLY);

            await reminder.update({
              recurrenceRule: null,
            });
            t.expect(reminder.recurrenceRule).toBeNull();
            t.expect(reminder.title).toBe(defaultEventData.title);
          });

          t.it('clears dates when set to null', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              startDate: new Date(2025, 0, 1),
              dueDate: new Date(2025, 0, 2),
              completionDate: new Date(2025, 0, 3),
            });

            t.expect(reminder.startDate).toBe(new Date(2025, 0, 1).toISOString());
            t.expect(reminder.dueDate).toBe(new Date(2025, 0, 2).toISOString());
            t.expect(reminder.completionDate).toBe(new Date(2025, 0, 3).toISOString());

            await reminder.update({
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              startDate: null,
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              dueDate: null,
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              completionDate: null,
            });

            t.expect(reminder.startDate).toBeNull();
            t.expect(reminder.dueDate).toBeNull();
            t.expect(reminder.completionDate).toBeNull();
            t.expect(reminder.title).toBe(defaultEventData.title);
          });

          t.it('distinguishes between null and undefined values for reminders', async () => {
            reminder = await createTestReminder(reminderCalendar, {
              location: 'Original location',
              notes: 'Original notes',
            });
            const originalNotes = reminder.notes;

            // Update with undefined values (should be ignored)
            await reminder.update({
              title: 'Updated Title',
            });

            t.expect(reminder.title).toBe('Updated Title');
            t.expect(reminder.notes).toBe(originalNotes);

            // Update with null values (should clear fields)
            await reminder.update({
              // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
              notes: null,
            });

            t.expect(reminder.title).toBe('Updated Title'); // Should remain from previous update
            t.expect(reminder.notes).toBe(''); // Should be cleared
          });

          t.afterEach(async () => {
            eventCalendar.delete();
            reminder?.delete();
          });
        });

        t.describe('Reminder.delete()', () => {
          let reminderCalendar: Calendar;
          let reminder: CalendarReminder;

          t.beforeAll(async () => {
            reminderCalendar = await getReminderCalendar();
          });

          t.it('deletes a reminder', async () => {
            reminder = await createTestReminder(reminderCalendar);
            await reminder.delete();

            t.expect(reminder.title).toBeNull();
            t.expect(reminder.location).toBeNull();
            t.expect(reminder.notes).toBeNull();
            t.expect(reminder.alarms).toBeNull();
            t.expect(reminder.recurrenceRule).toBeNull();
            t.expect(reminder.startDate).toBeNull();
            t.expect(reminder.dueDate).toBeNull();
          });

          t.it('preserves the reminder id after deletion', async () => {
            reminder = await createTestReminder(reminderCalendar);
            const reminderId = reminder.id;
            t.expect(reminderId).toBeTruthy();
            await reminder.delete();

            t.expect(reminder.title).toBeNull();
            t.expect(reminder.id).toBe(reminderId);
          });

          t.it('throws an error when deleting a non-existent reminder', async () => {
            reminder = await createTestReminder(reminderCalendar);
            await reminder.delete();
            t.expect(reminder.title).toBeNull();
            try {
              await reminder.delete();
            } catch (e) {
              t.expect(e).toBeDefined();
            }
          });

          t.afterEach(async () => {
            if (reminder?.title) {
              await reminder.delete();
            }
          });
        });
      });
    }

    t.describe('Attendee', () => {
      let calendar: Calendar;
      let event: CalendarEvent;

      t.beforeEach(async () => {
        calendar = await createTestCalendar();
        event = await createTestEvent(calendar);
      });

      if (Platform.OS === 'ios') {
        t.describe('Attendee on iOS', () => {
          t.it('createAttendee() throws UnavailabilityError on iOS', async () => {
            let error;
            try {
              await event.createAttendee(defaultAttendeeData);
            } catch (e) {
              error = e;
            }
            t.expect(error instanceof UnavailabilityError).toBe(true);
            t.expect((error as UnavailabilityError).message).toBe(
              new UnavailabilityError('CalendarEvent', 'createAttendee').message
            );
          });
        });
      }

      if (Platform.OS === 'android') {
        t.it('lists attendees for an event with attendees', async () => {
          const attendees = await event.getAttendees();
          t.expect(Array.isArray(attendees)).toBe(true);
          t.expect(attendees.length).toBe(0);
        });

        t.it('creates a new attendee', async () => {
          const attendee = await createTestAttendee(event);
          testAttendeeShape(attendee);
          t.expect(attendee).toBeDefined();
          t.expect(attendee.email).toBe(defaultAttendeeData.email);
          t.expect(attendee.name).toBe(defaultAttendeeData.name);
          t.expect(attendee.role).toBe(defaultAttendeeData.role);
          t.expect(attendee.status).toBe(defaultAttendeeData.status);
          t.expect(attendee.type).toBe(defaultAttendeeData.type);
        });

        t.it('lists attendees for an event', async () => {
          await createTestAttendee(event);
          const attendees = await event.getAttendees();
          t.expect(Array.isArray(attendees)).toBe(true);
          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].email).toBe(defaultAttendeeData.email);
          t.expect(attendees[0].name).toBe(defaultAttendeeData.name);
          t.expect(attendees[0].role).toBe(defaultAttendeeData.role);
          t.expect(attendees[0].status).toBe(defaultAttendeeData.status);
          t.expect(attendees[0].type).toBe(defaultAttendeeData.type);
        });

        t.it('updates an attendee name', async () => {
          const attendee = await createTestAttendee(event);
          const name = 'Updated Attendee';
          await attendee.update({
            name,
          });
          t.expect(attendee.name).toBe(name);
          const attendees = await event.getAttendees();
          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].name).toBe(name);
        });

        t.it('updates an attendee email', async () => {
          const attendee = await createTestAttendee(event);
          const email = 'updated@test.com';
          await attendee.update({
            email,
          });
          t.expect(attendee.email).toBe(email);
          const attendees = await event.getAttendees();
          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].email).toBe(email);
        });

        t.it('updates attendee role/status/type', async () => {
          const attendee = await createTestAttendee(event);
          const nextRole = AttendeeRole.ORGANIZER;
          const nextStatus = AttendeeStatus.TENTATIVE;
          const nextType = AttendeeType.NONE;

          await attendee.update({
            role: nextRole,
            status: nextStatus,
            type: nextType,
          });

          const attendees = await event.getAttendees();
          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].role).toBe(nextRole);
          t.expect(attendees[0].status).toBe(nextStatus);
          t.expect(attendees[0].type).toBe(nextType);
        });

        t.it('preserves attendee id when updating', async () => {
          const attendee = await createTestAttendee(event);
          const originalId = attendee.id;

          await attendee.update({ name: 'Changed Name', email: 'changed@test.com' });
          const attendees = await event.getAttendees();

          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].id).toBe(originalId);
        });

        t.it('preserves attendee data when updating an event', async () => {
          const attendee = await createTestAttendee(event);
          const name = 'Updated Attendee';
          const email = 'updated@test.com';
          await attendee.update({
            name,
            email,
          });
          const attendees = await event.getAttendees();
          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].name).toBe(name);
          t.expect(attendees[0].email).toBe(email);
          t.expect(attendees[0].role).toBe(defaultAttendeeData.role);
          t.expect(attendees[0].status).toBe(defaultAttendeeData.status);
          t.expect(attendees[0].type).toBe(defaultAttendeeData.type);
        });

        t.it('clears attendee email when set to null', async () => {
          const attendee = await createTestAttendee(event);
          await attendee.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            email: null,
          });
          t.expect(attendee.email).toBeNull();
          const attendees = await event.getAttendees();
          t.expect(attendees.length).toBe(1);
          t.expect(attendees[0].email).toBeNull();
        });

        t.it('clears attendee name when set to null', async () => {
          const attendee = await createTestAttendee(event);
          await attendee.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            name: null,
          });
          t.expect(attendee.name).toBeNull();
        });

        t.it('clears attendee role when set to null', async () => {
          const attendee = await createTestAttendee(event);
          await attendee.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            role: null,
          });
          t.expect(attendee.role).toBe(AttendeeRole.NONE);
        });

        t.it('clears attendee status when set to null', async () => {
          const attendee = await createTestAttendee(event);
          await attendee.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            status: null,
          });
          t.expect(attendee.status).toBe(AttendeeStatus.NONE);
        });

        t.it('clears attendee type when set to null', async () => {
          const attendee = await createTestAttendee(event);
          await attendee.update({
            // @ts-expect-error `null` clears the field at runtime, but the update types do not allow it yet.
            type: null,
          });
          t.expect(attendee.type).toBe(AttendeeType.NONE);
        });

        t.it('creates many attendees', async () => {
          const attendees = [
            await createTestAttendee(event),
            await createTestAttendee(event),
            await createTestAttendee(event),
          ];
          t.expect(attendees.length).toBe(3);
          t.expect(attendees.every((attendee) => attendee.name === defaultAttendeeData.name));
        });

        t.it('deletes an attendee', async () => {
          const attendee = await createTestAttendee(event);
          const attendees = await event.getAttendees();
          t.expect(attendees.length).toBe(1);

          await attendee.delete();
          const attendeesAfterDelete = await event.getAttendees();
          t.expect(attendeesAfterDelete.length).toBe(0);
        });

        t.it('throws when deleting attendee twice', async () => {
          const attendee = await createTestAttendee(event);

          await attendee.delete();

          let error: any = null;
          try {
            await attendee.delete();
          } catch (e) {
            error = e;
          }
          t.expect(error).toBeDefined();
        });
      }

      t.afterEach(async () => {
        await calendar.delete();
      });
    });
  });
}
