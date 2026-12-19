// Copyright 2021-present 650 Industries. All rights reserved.

import ExpoModulesCore
import Foundation
import React

let OBSERVED_EVENTS: Set<Notification.Name> = [
  // swiftlint:disable legacy_objc_type
  UIApplication.significantTimeChangeNotification,
  NSLocale.currentLocaleDidChangeNotification,
  // swiftlint:enable legacy_objc_type
]

@ExpoModule("ExpoLocalization")
public class LocalizationModule: Module {
  @Event("onLocalizationSettingsChanged")
  var onLocalizationSettingsChanged: () -> Void

  public override func didCreate() {
    setRTLPreferences()
  }

  public override func didStartListening(event: String) {
    OBSERVED_EVENTS.forEach {
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(LocalizationModule.localeChanged),
        name: $0,
        object: nil
      )
    }
  }

  public override func didStopListening(event: String) {
    OBSERVED_EVENTS.forEach {
      NotificationCenter.default.removeObserver(
        self,
        name: $0,
        object: nil
      )
    }
  }

  func setRTLPreferences() {
    let supportsRTL = Bundle.main.object(forInfoDictionaryKey: "ExpoLocalization_supportsRTL") as? Bool
    let forcesRTL = Bundle.main.object(forInfoDictionaryKey: "ExpoLocalization_forcesRTL") as? Bool

    // We call these methods before React loads to ensure it gets rendered correctly the first time the app is opened.
    // Uses required reason API based on the following reason: CA92.1
    if let i18nUtil = RCTI18nUtil.sharedInstance() {
      if let allowRTL = resolveRTL("ExpoLocalization_supportsRTLSetByConfig", supportsRTL, true) {
        i18nUtil.allowRTL(allowRTL)
      }
      if let forceRTL = resolveRTL("ExpoLocalization_forcesRTLSetByConfig", forcesRTL, false) {
        i18nUtil.forceRTL(forceRTL)
      }
    }
  }

  // The config plugin writes only non-default values. When an option is removed, apply the default once,
  // then leave the value to the app's own I18nManager calls.
  private func resolveRTL(_ key: String, _ configValue: Bool?, _ defaultValue: Bool) -> Bool? {
    let wasSetByConfig = UserDefaults.standard.object(forKey: key) as? Bool ?? true
    UserDefaults.standard.set(configValue != nil, forKey: key)
    return configValue ?? (wasSetByConfig ? defaultValue : nil)
  }

  @objc
  private func localeChanged() {
    onLocalizationSettingsChanged()
  }

  @JS
  func getLocales() -> [LocaleInfo] {
    return (Locale.preferredLanguages.isEmpty ? [Locale.current.identifier] : Locale.preferredLanguages)
      .map { languageTag -> LocaleInfo in
        let languageLocale = Locale.init(identifier: languageTag)

        return LocaleInfo(
          languageTag: languageTag,
          languageCode: languageLocale.language.languageCode?.identifier,
          scriptCode: languageLocale.language.script?.identifier,
          regionCode: languageLocale.region?.identifier,
          textDirection: languageLocale.language.characterDirection == .rightToLeft ? "rtl" : "ltr"
        )
      }
  }

  @JS
  func getCurrencies() -> [CurrencyInfo] {
    let locales = [Locale.current] + Locale.preferredLanguages.map { Locale(identifier: $0) }
    var codes = Set<String>()

    return locales.compactMap { locale in
      guard let code = locale.currency?.identifier, let symbol = locale.currencySymbol, codes.insert(code).inserted else {
        return nil
      }
      return CurrencyInfo(code: code, symbol: symbol)
    }
  }

  @JS
  func getCalendar() -> String {
    let identifier = Locale.current.calendar.identifier

    switch identifier {
    case .buddhist:
      return "buddhist"
    case .chinese:
      return "chinese"
    case .coptic:
      return "coptic"
    case .ethiopicAmeteAlem:
      return "ethioaa"
    case .ethiopicAmeteMihret:
      return "ethiopic"
    case .gregorian:
      return "gregory"
    case .hebrew:
      return "hebrew"
    case .indian:
      return "indian"
    case .islamic:
      return "islamic"
    case .islamicCivil:
      return "islamic-civil"
    case .islamicTabular:
      return "islamic-tbla"
    case .islamicUmmAlQura:
      return "islamic-umalqura"
    case .japanese:
      return "japanese"
    case .persian:
      return "persian"
    case .republicOfChina:
      return "roc"
    case .iso8601:
      return "iso8601"
    @unknown default:
      log.error(
        "Unhandled `Calendar.Identifier` value: \(identifier), returning `iso8601` as fallback. Add the missing case as soon as possible."
      )
      return "iso8601"
    }
  }

  @JS
  func getFirstWeekday() -> Int {
    return Locale.current.calendar.firstWeekday
  }

  @JS
  func getMeasurementSystem() -> String {
    switch Locale.current.measurementSystem {
    case .us:
      return "us"
    case .uk:
      return "uk"
    default:
      return "metric"
    }
  }

  @JS
  func getNumberFormat() -> NumberFormatInfo {
    let locale = Locale.current
    return NumberFormatInfo(
      decimalSeparator: locale.decimalSeparator,
      groupingSeparator: locale.groupingSeparator
    )
  }

  @JS
  func getRegion() -> String? {
    return Locale.current.region?.identifier
  }

  @JS
  func getTemperatureUnit() -> String {
    let unit = UnitTemperature(forLocale: .current, usage: .weather)
    return unit == .fahrenheit ? "fahrenheit" : "celsius"
  }

  @JS
  func getTimeZone() -> String {
    return TimeZone.autoupdatingCurrent.identifier
  }

  static func uses24HourClock(locale: Locale = .current) -> Bool {
    let hourCycle = locale.hourCycle
    return hourCycle == .zeroToTwentyThree || hourCycle == .oneToTwentyFour
  }

  @JS
  func getUses24hourClock() -> Bool {
    return Self.uses24HourClock()
  }
}
