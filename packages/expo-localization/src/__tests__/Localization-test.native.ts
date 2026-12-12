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

function validateNumber(result: unknown): asserts result is number {
  expect(typeof result).toBe('number');
}

function validateBoolean(result: unknown): asserts result is boolean {
  expect(typeof result).toBe('boolean');
}

describe(`Localization methods`, () => {
  it(`expect getLocales to return locale`, async () => {
    const { languageTag, languageCode, scriptCode, regionCode, textDirection } =
      Localization.getLocales()[0];

    validateString(languageTag);
    validateString(languageCode);
    validateString(scriptCode);
    validateString(regionCode);
    validateString(textDirection);
  });

  it(`expect getCurrencies to return currencies`, async () => {
    const currencies = Localization.getCurrencies();

    expect(currencies.length).toBeGreaterThan(0);
    for (const { code, symbol } of currencies) {
      validateString(code);
      validateString(symbol);
    }
  });

  it(`expect getCalendar to return calendar`, async () => {
    validateString(Localization.getCalendar());
  });

  it(`expect getFirstWeekday to return a number`, async () => {
    validateNumber(Localization.getFirstWeekday());
  });

  it(`expect getMeasurementSystem to return measurement system`, async () => {
    validateString(Localization.getMeasurementSystem());
  });

  it(`expect getNumberFormat to return separators`, async () => {
    const { decimalSeparator, groupingSeparator } = Localization.getNumberFormat();

    validateString(decimalSeparator);
    validateString(groupingSeparator);
  });

  it(`expect getRegion to return region`, async () => {
    validateString(Localization.getRegion());
  });

  it(`expect getTemperatureUnit to return temperature unit`, async () => {
    validateString(Localization.getTemperatureUnit());
  });

  it(`expect getTimeZone to return time zone`, async () => {
    validateString(Localization.getTimeZone());
  });

  it(`expect getUses24hourClock to return a boolean`, async () => {
    validateBoolean(Localization.getUses24hourClock());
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
