import i18n from 'i18n-js';

import * as Localization from '../Localization';

const en = {
  good: 'good',
  morning: 'morning',
};

const fr = {
  good: 'bien',
  morning: 'matin',
};

const pl = {
  good: 'dobry',
  morning: 'rano',
};

function validateString(result: unknown): asserts result is string {
  expect(typeof result).toBe('string');
  expect((result as string).length).toBeGreaterThan(0);
}

function validateNull(result: unknown): asserts result is null {
  expect(result).toBeNull();
}

describe(`Localization methods`, () => {
  it(`expect getLocales to return locale`, async () => {
    const {
      languageTag,
      languageCode,
      textDirection,
      regionCode,
      // following values are null on web
      scriptCode,
    } = Localization.getLocales()[0];
    validateString(languageTag);
    validateString(languageCode);
    validateString(textDirection);
    validateString(regionCode);

    validateNull(scriptCode);
  });

  it(`expect getCurrencies to return an empty list`, async () => {
    expect(Localization.getCurrencies()).toEqual([]);
  });

  it(`expect getCalendar to return calendar`, async () => {
    validateString(Localization.getCalendar());
  });

  it(`expect getFirstWeekday to return the first day of the week`, async () => {
    expect(Localization.getFirstWeekday()).toBe(Localization.Weekday.SUNDAY);
  });

  it(`expect getMeasurementSystem to return null`, async () => {
    validateNull(Localization.getMeasurementSystem());
  });

  it(`expect getNumberFormat to return separators`, async () => {
    const { decimalSeparator, groupingSeparator } = Localization.getNumberFormat();

    validateString(decimalSeparator);
    validateString(groupingSeparator);
  });

  it(`expect getRegion to return region`, async () => {
    validateString(Localization.getRegion());
  });

  it(`expect getTimeZone to return time zone`, async () => {
    validateString(Localization.getTimeZone());
  });

  it(`expect getTemperatureUnit to return temperature unit`, async () => {
    validateString(Localization.getTemperatureUnit());
  });

  it(`expect getUses24hourClock to return a boolean`, async () => {
    expect(typeof Localization.getUses24hourClock()).toBe('boolean');
  });
});

describe(`Localization works with i18n-js`, () => {
  i18n.locale = Localization.getLocales()[0].languageCode ?? 'en';
  i18n.translations = { en, fr, pl };
  i18n.missingTranslationPrefix = 'EE: ';
  i18n.fallbacks = true;

  it(`expect language to match strings (en, pl, fr supported)`, async () => {
    const target = 'good';

    i18n.locale = Localization.getLocales()[0].languageCode ?? 'en';

    const expoPredictedLangTag = Localization.getLocales()[0].languageCode ?? 'en';
    const translation = i18n.translations[expoPredictedLangTag];

    expect((translation as any)[target]).toBe(i18n.t(target));
  });
});
