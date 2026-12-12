// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Foundation
import Testing
import UIKit

@testable import ExpoLocalization
@testable import ExpoModulesCore

@Suite("LocalizationModule in JavaScript")
@JavaScriptActor
struct LocalizationModuleJavaScriptTests {
  let appContext: AppContext
  let runtime: ExpoRuntime

  init() throws {
    appContext = TestAppContext()
    runtime = try appContext.runtime
    appContext.moduleRegistry.register(module: LocalizationModule(appContext: appContext), name: nil)
  }

  private func eval(_ source: String) throws -> String {
    let runtime = runtime
    return try runtime.execute {
      return try runtime.eval(source).asString()
    }
  }

  @Test
  func `getLocales returns every locale field, with null for a missing value`() throws {
    let keys = try eval("JSON.stringify(Object.keys(expo.modules.ExpoLocalization.getLocales()[0]).sort())")
    #expect(
      keys == """
        ["languageCode","languageTag","regionCode","scriptCode","textDirection"]
        """
    )
    let hasUndefined = try eval(
      """
      String(expo.modules.ExpoLocalization.getLocales().some(locale => Object.values(locale).includes(undefined)))
      """
    )
    #expect(hasUndefined == "false")
  }

  @Test
  func `getCurrencies returns unique currencies with a string code and symbol`() throws {
    let result = try eval(
      """
      (() => {
        const currencies = expo.modules.ExpoLocalization.getCurrencies();
        const valid = currencies.every(({ code, symbol }) => typeof code === 'string' && typeof symbol === 'string');
        const unique = new Set(currencies.map(({ code }) => code)).size === currencies.length;
        return String(Array.isArray(currencies) && valid && unique);
      })()
      """
    )
    #expect(result == "true")
  }

  @Test
  func `getFirstWeekday returns a weekday from 1 to 7`() throws {
    let weekday = try eval("String(expo.modules.ExpoLocalization.getFirstWeekday())")
    #expect((1...7).map(String.init).contains(weekday))
  }

  @Test
  func `getMeasurementSystem returns a known system`() throws {
    let system = try eval("expo.modules.ExpoLocalization.getMeasurementSystem()")
    #expect(["metric", "us", "uk"].contains(system))
  }

  @Test
  func `getNumberFormat returns both separators`() throws {
    let keys = try eval("JSON.stringify(Object.keys(expo.modules.ExpoLocalization.getNumberFormat()).sort())")
    #expect(keys == #"["decimalSeparator","groupingSeparator"]"#)
  }

  @Test
  func `getTemperatureUnit returns a known unit`() throws {
    let unit = try eval("expo.modules.ExpoLocalization.getTemperatureUnit()")
    #expect(["celsius", "fahrenheit"].contains(unit))
  }

  @Test
  func `getTimeZone returns a time zone identifier`() throws {
    let timeZone = try eval("expo.modules.ExpoLocalization.getTimeZone()")
    #expect(!timeZone.isEmpty)
  }

  @Test
  func `getUses24hourClock returns a boolean`() throws {
    let type = try eval("typeof expo.modules.ExpoLocalization.getUses24hourClock()")
    #expect(type == "boolean")
  }

  @Test
  func `sends the event once for each notification until the last listener is removed`() throws {
    let runtime = runtime
    try runtime.execute {
      try runtime.eval(
        """
        globalThis.received = []
        globalThis.firstSubscription = expo.modules.ExpoLocalization.addListener('onLocalizationSettingsChanged', payload => {
          received.push('first:' + typeof payload)
        })
        globalThis.secondSubscription = expo.modules.ExpoLocalization.addListener('onLocalizationSettingsChanged', payload => {
          received.push('second:' + typeof payload)
        })
        """
      )
    }

    NotificationCenter.default.post(name: UIApplication.significantTimeChangeNotification, object: nil)
    #expect(try eval("JSON.stringify(received.splice(0))") == #"["first:undefined","second:undefined"]"#)

    try runtime.execute {
      try runtime.eval("firstSubscription.remove()")
    }
    NotificationCenter.default.post(name: UIApplication.significantTimeChangeNotification, object: nil)
    #expect(try eval("JSON.stringify(received.splice(0))") == #"["second:undefined"]"#)

    try runtime.execute {
      try runtime.eval("secondSubscription.remove()")
    }
    NotificationCenter.default.post(name: UIApplication.significantTimeChangeNotification, object: nil)
    #expect(try eval("JSON.stringify(received.splice(0))") == "[]")
  }
}
