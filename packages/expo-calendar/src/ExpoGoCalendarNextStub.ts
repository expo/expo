import type { PermissionResponse } from 'expo';

class ExpoGoCalendarNextStub {
  static readonly ExpoCalendar = class ExpoCalendar {
    constructor() {
      throw new Error('`Calendar` is not yet available in the Expo Go managed workflow.');
    }

    addEventWithForm() {
      throw new Error('Calendar@next functionality is not available in Expo Go');
    }
  };
  static readonly ExpoCalendarEvent = class ExpoCalendarEvent {
    constructor() {
      throw new Error('`CalendarEvent` is not yet available in the Expo Go managed workflow.');
    }
  };

  static readonly ExpoCalendarReminder = class ExpoCalendarReminder {
    constructor() {
      throw new Error('`CalendarReminder` is not yet available in the Expo Go managed workflow.');
    }
  };

  static readonly ExpoCalendarAttendee = class ExpoCalendarAttendee {
    constructor() {
      throw new Error('`CalendarAttendee` is not yet available in the Expo Go managed workflow.');
    }
  };

  static getDefaultCalendarSync(): void {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static createCalendar(): void {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async getCalendars(): Promise<void> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async getCalendarById(): Promise<void> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async getEventById(): Promise<void> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async getReminderById(): Promise<void> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async listEvents(): Promise<void> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async presentPicker(): Promise<void> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async requestCalendarPermissions(writeOnly?: boolean): Promise<PermissionResponse> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async getCalendarPermissions(writeOnly?: boolean): Promise<PermissionResponse> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async requestRemindersPermissions(): Promise<PermissionResponse> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static async getRemindersPermissions(): Promise<PermissionResponse> {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }

  static getSourcesSync(): void {
    throw new Error('Calendar@next functionality is not available in Expo Go');
  }
}

export default ExpoGoCalendarNextStub;
