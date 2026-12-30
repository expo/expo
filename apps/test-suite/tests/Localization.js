import * as Localization from 'expo-localization';
import i18n from 'i18n-js';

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

export const name = 'Localization';

export function test(t) {
  function validateString(result) {
    t.expect(result).toBeDefined();
    t.expect(typeof result).toBe('string');
    t.expect(result.length > 0).toBe(true);
  }

  t.describe(`Localization methods`, () => {
    t.it('expect to getLocales return preferred locales', () => {
      const locales = Localization.getLocales();
      t.expect(locales.length).toBeGreaterThanOrEqual(1);
      const { languageTag, languageCode, textDirection } = locales[0];
      validateString(languageTag);
      validateString(languageCode);
      t.expect(['rtl', 'ltr'].includes(textDirection)).toBe(true);
    });

    t.it('expect getCurrencies to return unique currencies', () => {
      const currencies = Localization.getCurrencies();
      t.expect(Array.isArray(currencies)).toBe(true);
      for (const { code, symbol } of currencies) {
        validateString(code);
        validateString(symbol);
      }
      t.expect(new Set(currencies.map(({ code }) => code)).size).toBe(currencies.length);
    });

    t.it('expect getCalendar to return a string or null', () => {
      const calendar = Localization.getCalendar();
      t.expect(calendar === null || typeof calendar === 'string').toBe(true);
    });

    t.it('expect getFirstWeekday to return a number or null', () => {
      const firstWeekday = Localization.getFirstWeekday();
      t.expect(firstWeekday === null || typeof firstWeekday === 'number').toBe(true);
    });

    t.it('expect getMeasurementSystem to return a known system or null', () => {
      const measurementSystem = Localization.getMeasurementSystem();
      t.expect(
        measurementSystem === null || ['metric', 'us', 'uk'].includes(measurementSystem)
      ).toBe(true);
    });

    t.it('expect getNumberFormat to return separators', () => {
      const { decimalSeparator, groupingSeparator } = Localization.getNumberFormat();
      // following properties can be nullish if the locale does not provide them
      t.expect(decimalSeparator).toBeDefined();
      t.expect(groupingSeparator).toBeDefined();
    });

    t.it('expect getRegion to return a string or null', () => {
      const region = Localization.getRegion();
      t.expect(region === null || typeof region === 'string').toBe(true);
    });

    t.it('expect getTemperatureUnit to return a known unit or null', () => {
      const temperatureUnit = Localization.getTemperatureUnit();
      t.expect(
        temperatureUnit === null || ['celsius', 'fahrenheit'].includes(temperatureUnit)
      ).toBe(true);
    });

    t.it('expect getTimeZone to return a string or null', () => {
      const timeZone = Localization.getTimeZone();
      t.expect(timeZone === null || typeof timeZone === 'string').toBe(true);
    });

    t.it('expect getUses24hourClock to return a boolean or null', () => {
      const uses24hourClock = Localization.getUses24hourClock();
      t.expect(uses24hourClock === null || typeof uses24hourClock === 'boolean').toBe(true);
    });
  });

  t.describe(`Localization works with i18n-js`, () => {
    i18n.locale = Localization.getLocales()[0].languageCode;
    i18n.translations = { en, fr, pl };
    i18n.missingTranslationPrefix = 'EE: ';
    i18n.fallbacks = true;

    t.it('expect language to match strings (en, pl, fr supported)', async () => {
      const target = 'good';

      i18n.locale = Localization.getLocales()[0].languageCode;

      const expoPredictedLangTag = Localization.getLocales()[0].languageCode;
      const translation = i18n.translations[expoPredictedLangTag] ?? en;

      t.expect(translation[target]).toBe(i18n.t(target));
    });
  });
}
