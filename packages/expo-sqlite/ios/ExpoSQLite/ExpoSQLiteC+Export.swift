// Under Swift Package Manager, SQLite is the separate ExpoSQLiteC module. CocoaPods compiles it
// into this module instead, so it has no ExpoSQLiteC to import.
#if canImport(ExpoSQLiteC)
@_exported import ExpoSQLiteC
#endif
