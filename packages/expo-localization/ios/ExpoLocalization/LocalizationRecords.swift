// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore

@Record
struct LocaleInfo {
  var languageTag: String
  var languageCode: String?
  var scriptCode: String?
  var regionCode: String?
  var textDirection: String
}

@Record
struct CurrencyInfo {
  var code: String
  var symbol: String
}

@Record
struct NumberFormatInfo {
  var decimalSeparator: String?
  var groupingSeparator: String?
}
