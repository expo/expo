#include <ExpoSQLiteConfig/ExpoSQLiteConfig.h>

#if EXPO_SQLITE_USE_SQLCIPHER
#include "../../../vendor/sqlcipher/sqlite3.h"
#else
#include "../../../vendor/sqlite3/sqlite3.h"
#endif
