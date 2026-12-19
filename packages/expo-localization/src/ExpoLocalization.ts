/* eslint-env browser */
import { type EventSubscription, Platform } from 'expo';

import type {
  CalendarIdentifier,
  Currency,
  Locale,
  MeasurementSystem,
  NumberFormat,
  TemperatureUnit,
  Weekday,
} from './Localization.types';

const FALLBACK_LOCALE = 'en-US';
const LANGUAGE_CHANGE_EVENT = 'languagechange';

// https://wisevoter.com/country-rankings/countries-that-use-fahrenheit/
const USES_FAHRENHEIT = new Set([
  'AG',
  'BS',
  'BZ',
  'CY',
  'FM',
  'KN',
  'KY',
  'LR',
  'MH',
  'MS',
  'PW',
  'TC',
  'US',
  'VG',
]);

// https://localizejs.com/articles/localizing-for-right-to-left-languages-the-issues-to-consider
const USES_RTL = new Set([
  'ar',
  'arc',
  'ckb',
  'dv',
  'fa',
  'ha',
  'he',
  'khw',
  'ks',
  'ps',
  'sd',
  'ur',
  'yi',
]);

export function addSettingsListener(
  // NOTE(@kitten): We never use the event's data
  listener: (event?: unknown) => void
): EventSubscription {
  addEventListener(LANGUAGE_CHANGE_EVENT, listener);
  return {
    remove: () => removeEventListener(LANGUAGE_CHANGE_EVENT, listener),
  };
}

function getNavigatorLanguages(): [string, ...string[]] {
  if (Platform.isDOMAvailable) {
    if (navigator.languages?.length > 0) {
      return navigator.languages as [string, ...string[]];
    } else if (navigator.language) {
      return [navigator.language];
    }
  }
  const options = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions() : null;
  return [options?.locale || FALLBACK_LOCALE];
}

function getNavigatorLanguage(): string {
  return getNavigatorLanguages()[0];
}

function isObject(value: unknown): value is object {
  return value != null && typeof value === 'object';
}

function getLocaleFirstDay(locale: Intl.Locale): number | null {
  if ('getWeekInfo' in locale) {
    const { firstDay } = locale.getWeekInfo();

    if (firstDay != null) {
      return firstDay;
    }
  }

  if ('weekInfo' in locale) {
    const { weekInfo } = locale;

    if (isObject(weekInfo) && 'firstDay' in weekInfo) {
      const { firstDay } = weekInfo;

      if (typeof firstDay === 'number') {
        return firstDay;
      }
    }
  }

  return null;
}

function getLocaleTextDirection(locale: Intl.Locale): Locale['textDirection'] {
  if ('getTextInfo' in locale) {
    const { direction } = locale.getTextInfo();

    if (direction != null) {
      return direction;
    }
  }

  if ('textInfo' in locale) {
    const { textInfo } = locale;

    if (isObject(textInfo) && 'direction' in textInfo) {
      const { direction } = textInfo;

      if (direction === 'ltr' || direction === 'rtl') {
        return direction;
      }
    }
  }

  return USES_RTL.has(locale.language) ? 'rtl' : 'ltr';
}

function parseLocale(language: string): Intl.Locale | undefined {
  try {
    if (typeof Intl !== 'undefined') {
      return new Intl.Locale(language);
    }
  } catch {}

  return;
}

function getRegion(): string | null {
  return parseLocale(getNavigatorLanguage())?.region ?? null;
}

export default {
  getLocales(): [Locale, ...Locale[]] {
    const languages = getNavigatorLanguages();

    return languages.map((languageTag) => {
      const locale = parseLocale(languageTag);

      return {
        languageTag,
        languageCode: locale?.language || languageTag.split('-')[0] || 'en',
        scriptCode: locale?.script || null,
        regionCode: locale?.region || null,
        textDirection: locale != null ? getLocaleTextDirection(locale) : 'ltr',
      };
    }) as [Locale, ...Locale[]];
  },
  getCurrencies(): Currency[] {
    return [];
  },
  getCalendar(): CalendarIdentifier | null {
    try {
      const { calendar } = Intl.DateTimeFormat(getNavigatorLanguage()).resolvedOptions();
      return calendar != null ? (calendar as CalendarIdentifier) : null;
    } catch {
      return null;
    }
  },
  getFirstWeekday(): Weekday | null {
    const locale = parseLocale(getNavigatorLanguage());

    if (locale == null) {
      return null;
    }

    const firstDay = getLocaleFirstDay(locale);

    // `Intl.Locale` numbers the days from Monday (1) to Sunday (7). `Weekday` numbers them from Sunday (1) to Saturday (7).
    return firstDay != null && firstDay >= 1 && firstDay <= 7
      ? (((firstDay % 7) + 1) as Weekday)
      : null;
  },
  getMeasurementSystem(): MeasurementSystem | null {
    return null;
  },
  getNumberFormat(): NumberFormat {
    try {
      // Some locales (like pl-PL) do not group 4-digit numbers
      const parts = new Intl.NumberFormat(getNavigatorLanguage()).formatToParts(10000.1);

      return {
        decimalSeparator: parts.find((part) => part.type === 'decimal')?.value ?? null,
        groupingSeparator: parts.find((part) => part.type === 'group')?.value ?? null,
      };
    } catch {
      return { decimalSeparator: null, groupingSeparator: null };
    }
  },
  getRegion,
  getTemperatureUnit(): TemperatureUnit | null {
    const region = getRegion();
    return region ? (USES_FAHRENHEIT.has(region) ? 'fahrenheit' : 'celsius') : null;
  },
  getTimeZone(): string | null {
    const options = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions() : null;
    return options?.timeZone ?? null;
  },
  getUses24hourClock(): boolean | null {
    try {
      // resolvedOptions() only returns hourCycle and hour12 when the format includes an hour
      const { hourCycle, hour12 } = Intl.DateTimeFormat(getNavigatorLanguage(), {
        hour: 'numeric',
      }).resolvedOptions();

      if (hourCycle != null) {
        return hourCycle === 'h23' || hourCycle === 'h24';
      }

      return hour12 != null ? !hour12 : null;
    } catch {
      return null;
    }
  },
};
