// The flags Swift Package Manager builds SQLite with for expo-sqlite. A checked-in Package.swift
// cannot read Podfile.properties.json, so these are ExpoSQLite.podspec's default flags, in its
// order. They are defined here, not as target settings, so that the amalgamation and the Swift
// Clang importer see the same declarations, such as the session API behind SQLITE_ENABLE_SESSION.

#pragma once

#ifndef HAVE_USLEEP
#define HAVE_USLEEP 1
#endif
#ifndef SQLITE_ENABLE_LOCKING_STYLE
#define SQLITE_ENABLE_LOCKING_STYLE 0
#endif
#ifndef SQLITE_ENABLE_BYTECODE_VTAB
#define SQLITE_ENABLE_BYTECODE_VTAB 1
#endif
#ifndef SQLITE_TEMP_STORE
#define SQLITE_TEMP_STORE 2
#endif
#ifndef SQLITE_ENABLE_SESSION
#define SQLITE_ENABLE_SESSION 1
#endif
#ifndef SQLITE_ENABLE_PREUPDATE_HOOK
#define SQLITE_ENABLE_PREUPDATE_HOOK 1
#endif
#ifndef SQLITE_ENABLE_MATH_FUNCTIONS
#define SQLITE_ENABLE_MATH_FUNCTIONS 1
#endif
#ifndef SQLITE_ENABLE_API_ARMOR
#define SQLITE_ENABLE_API_ARMOR 1
#endif
#ifndef SQLITE_ENABLE_FTS4
#define SQLITE_ENABLE_FTS4 1
#endif
#ifndef SQLITE_ENABLE_FTS3_PARENTHESIS
#define SQLITE_ENABLE_FTS3_PARENTHESIS 1
#endif
#ifndef SQLITE_ENABLE_FTS5
#define SQLITE_ENABLE_FTS5 1
#endif
