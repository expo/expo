// Not ExpoSQLiteC.h: sqlite3.c embeds sqlite3.h and defines `sqlite3_version` in that copy, which
// the include guard of an earlier sqlite3.h would skip.
#include "SQLiteBuildFlags.h"
#include "../../vendor/sqlite3/sqlite3.c"
