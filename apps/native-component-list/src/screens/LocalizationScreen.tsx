import * as Localization from 'expo-localization';
import i18n from 'i18n-js';
import { ScrollView, StyleSheet, View } from 'react-native';

import HeadingText from '../components/HeadingText';
import MonoText from '../components/MonoText';

i18n.fallbacks = true;
i18n.locale = Localization.getLocales()[0].languageTag;
i18n.translations = {
  en: {
    phrase: 'Hello my friend',
    default: 'English language only',
  },
  es: {
    phrase: 'Hola mi amigo',
  },
};

function HooksLocalizationSection() {
  const locales = Localization.useLocales();
  const currencies = Localization.useCurrencies();
  const calendar = Localization.useCalendar();
  const firstWeekday = Localization.useFirstWeekday();
  const measurementSystem = Localization.useMeasurementSystem();
  const numberFormat = Localization.useNumberFormat();
  const region = Localization.useRegion();
  const temperatureUnit = Localization.useTemperatureUnit();
  const timeZone = Localization.useTimeZone();
  const uses24hourClock = Localization.useUses24hourClock();

  return (
    <>
      <HeadingText>Locales in Preference Order (hook)</HeadingText>
      <MonoText>{JSON.stringify(locales, null, 2)}</MonoText>
      <HeadingText>Currencies (hook)</HeadingText>
      <MonoText>{JSON.stringify(currencies, null, 2)}</MonoText>
      <HeadingText>Calendar (hook)</HeadingText>
      <MonoText>{JSON.stringify(calendar)}</MonoText>
      <HeadingText>First Weekday (hook)</HeadingText>
      <MonoText>{JSON.stringify(firstWeekday)}</MonoText>
      <HeadingText>Measurement System (hook)</HeadingText>
      <MonoText>{JSON.stringify(measurementSystem)}</MonoText>
      <HeadingText>Number Format (hook)</HeadingText>
      <MonoText>{JSON.stringify(numberFormat, null, 2)}</MonoText>
      <HeadingText>Region (hook)</HeadingText>
      <MonoText>{JSON.stringify(region)}</MonoText>
      <HeadingText>Temperature Unit (hook)</HeadingText>
      <MonoText>{JSON.stringify(temperatureUnit)}</MonoText>
      <HeadingText>Time Zone (hook)</HeadingText>
      <MonoText>{JSON.stringify(timeZone)}</MonoText>
      <HeadingText>Uses 24-hour Clock (hook)</HeadingText>
      <MonoText>{JSON.stringify(uses24hourClock)}</MonoText>
    </>
  );
}

LocalizationScreen.navigationOptions = {
  title: 'Localization',
};

export default function LocalizationScreen() {
  return (
    <ScrollView>
      <View style={styles.container}>
        <HooksLocalizationSection />

        <HeadingText>Locales in Preference Order</HeadingText>
        <MonoText>{JSON.stringify(Localization.getLocales(), null, 2)}</MonoText>

        <HeadingText>Currencies</HeadingText>
        <MonoText>{JSON.stringify(Localization.getCurrencies(), null, 2)}</MonoText>

        <HeadingText>Calendar</HeadingText>
        <MonoText>{JSON.stringify(Localization.getCalendar())}</MonoText>

        <HeadingText>First Weekday</HeadingText>
        <MonoText>{JSON.stringify(Localization.getFirstWeekday())}</MonoText>

        <HeadingText>Measurement System</HeadingText>
        <MonoText>{JSON.stringify(Localization.getMeasurementSystem())}</MonoText>

        <HeadingText>Number Format</HeadingText>
        <MonoText>{JSON.stringify(Localization.getNumberFormat(), null, 2)}</MonoText>

        <HeadingText>Region</HeadingText>
        <MonoText>{JSON.stringify(Localization.getRegion())}</MonoText>

        <HeadingText>Temperature Unit</HeadingText>
        <MonoText>{JSON.stringify(Localization.getTemperatureUnit())}</MonoText>

        <HeadingText>Time Zone</HeadingText>
        <MonoText>{JSON.stringify(Localization.getTimeZone())}</MonoText>

        <HeadingText>Uses 24-hour Clock</HeadingText>
        <MonoText>{JSON.stringify(Localization.getUses24hourClock())}</MonoText>
      </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  languageBox: {
    padding: 10,
    borderWidth: 1,
  },
  picker: {
    borderWidth: 1,
    padding: 0,
    margin: 0,
  },
  container: {
    padding: 10,
  },
});
