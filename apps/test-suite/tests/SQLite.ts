import { Asset } from 'expo-asset';
import * as FS from 'expo-file-system/legacy';
import type { SharedObject } from 'expo-modules-core';
import * as SQLite from 'expo-sqlite';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import path from 'path';
import semver from 'semver';

import type { JasmineInterface } from '../types';
import { requireNotNull } from '../utils/requireNotNull';

export const name = 'SQLite';

if (process.env.EXPO_OS === 'web') {
  SQLite.configureWeb({ wasmURL: require('../assets/wa-sqlite-fts.wasm') });
}

interface UserEntity {
  name: string;
  k: number;
  j: number;
}

export function test({
  describe,
  expect,
  it,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  ...t
}: JasmineInterface) {
  const nativeDescribe = process.env.EXPO_OS !== 'web' ? describe : t.xdescribe;
  const nativeIt = process.env.EXPO_OS !== 'web' ? it : t.xit;

  describe('Basic tests', () => {
    it('should be able to drop + create a table, insert, query', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
`);
      const statement = await db.prepareAsync('INSERT INTO users (name, k, j) VALUES (?, ?, ?)');
      await statement.executeAsync('Tim Duncan', 1, 23.4);
      await statement.executeAsync(['Manu Ginobili', 5, 72.8]);
      await statement.executeAsync(['Nikhilesh Sigatapu', 7, 42.14]);

      const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(3);
      expect(results[0].j).toBeCloseTo(23.4);
      await statement.finalizeAsync();
      await db.closeAsync();
    });

    it(`should use newer SQLite version`, async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      const row = await db.getFirstAsync<{ 'sqlite_version()': string }>('SELECT sqlite_version()');
      expect(semver.gte(requireNotNull(row)['sqlite_version()'], '3.53.3')).toBe(true);
      await db.closeAsync();
    });

    it('unixepoch() is supported', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      const row = await db.getFirstAsync<{ 'unixepoch()': number }>('SELECT unixepoch()');
      expect(row?.['unixepoch()']).toBeTruthy();
      await db.closeAsync();
    });

    it('should support bigger integers than int32_t', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      const value = 1700007974511;
      const row = await db.getFirstAsync<{ value: number }>(`SELECT ${value} as value`);
      expect(row?.['value']).toBe(value);
      const row2 = await db.getFirstAsync<{ value: number }>('SELECT $value as value', {
        $value: value,
      });
      expect(row2?.['value']).toBe(value);
      await db.closeAsync();
    });

    it('should support PRAGMA statements', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS test;
CREATE TABLE IF NOT EXISTS test (id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      const results = await db.getAllAsync<any>('PRAGMA table_info(test)');
      expect(results.length).toBe(2);
      expect(results[0].name).toBe('id');
      expect(results[1].name).toBe('name');

      // a no-result pragma
      await db.runAsync('PRAGMA case_sensitive_like = true');

      // a setter/getter pragma
      await db.runAsync('PRAGMA user_version = 123');
      const info = await db.getFirstAsync<any>('PRAGMA user_version');
      expect(info.user_version).toBe(123);

      await db.closeAsync();
    });

    it('should enable SQLITE_ENABLE_API_ARMOR', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      const rows = await db.getAllAsync<{ compile_options: string }>('PRAGMA compile_options');
      expect(rows.map((row) => row.compile_options)).toContain('ENABLE_API_ARMOR');
      await db.closeAsync();
    });

    it('should support utf-8', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(
        'CREATE TABLE translations (id INTEGER PRIMARY KEY NOT NULL, key TEXT, value TEXT);'
      );
      const statement = await db.prepareAsync(
        'INSERT INTO translations (key, value) VALUES (?, ?)'
      );
      await statement.executeAsync('hello', '哈囉');
      await statement.finalizeAsync();

      const result = await db.getFirstAsync<any>('SELECT * FROM translations');
      expect(result.key).toBe('hello');
      expect(result.value).toBe('哈囉');

      await db.closeAsync();
    });

    it('using getAllAsync for write operations should only run once', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS test;
CREATE TABLE IF NOT EXISTS test (id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      let error = null;
      try {
        await db.getAllAsync('INSERT INTO test (id, name) VALUES (?, ?)', 0, 'aaa');
      } catch (e) {
        error = e;
      }
      // If running twice, the second insertion will fail because of the primary key constraint
      expect(error).toBeNull();

      await db.closeAsync();
    });

    it('should support tagged template literals syntax', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.sql`DROP TABLE IF EXISTS users`;
      await db.sql`CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL)`;
      await db.sql`INSERT INTO users (name, k, j) VALUES (${'John'}, ${42}, ${42.1})`;
      const inputs = {
        name: 'Alice',
        k: 123,
        j: 123.4,
      };
      await db.sql`INSERT INTO users (name, k, j) VALUES (${inputs.name}, ${inputs.k}, ${inputs.j})`;

      const sql = db.sql;
      const results = await sql<UserEntity>`SELECT * FROM users`;
      expect(results.length).toBe(2);
      expect(results[0].name).toBe('John');
      expect(results[0].k).toBe(42);
      expect(results[0].j).toBeCloseTo(42.1);
      expect(results[1].name).toBe('Alice');
      expect(results[1].k).toBe(123);
      expect(results[1].j).toBeCloseTo(123.4);

      const results2 = await sql<UserEntity>`SELECT * FROM users WHERE name = ${inputs.name}`;
      expect(results2.length).toBe(1);
      expect(results2[0].name).toBe('Alice');

      const updated =
        (await sql`INSERT INTO users (name, k, j) VALUES (${'Bob'}, ${33}, ${33.1})`) as SQLite.SQLiteRunResult;
      expect(updated.lastInsertRowId).toBeGreaterThan(0);
      expect(updated.changes).toBe(1);

      const results3 = await sql<UserEntity>`SELECT * FROM users`;
      expect(results3.length).toBe(3);

      const names: string[] = [];
      for await (const user of sql<UserEntity>`SELECT * FROM users ORDER BY name ASC`.each()) {
        names.push(user.name);
      }
      expect(names).toEqual(['Alice', 'Bob', 'John']);

      const firstEntity =
        await sql<UserEntity>`SELECT * FROM users ORDER BY name ASC LIMIT 1`.first();
      expect(firstEntity?.name).toBe('Alice');
      const firstEntity2 =
        sql<UserEntity>`SELECT * FROM users ORDER BY name ASC LIMIT 1`.firstSync();
      expect(firstEntity2?.name).toBe('Alice');

      const notFoundEntity =
        await sql<UserEntity>`SELECT * FROM users WHERE name = ${'Non-existent'}`.first();
      expect(notFoundEntity).toBeNull();

      await db.closeAsync();
    });

    it('should support math functions', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      expect(
        (await db.getFirstAsync<{ result: number }>('SELECT sqrt(2) as result'))?.result
      ).toBeCloseTo(1.4142135623730951);
      expect(
        (await db.getFirstAsync<{ result: number }>('SELECT pi() as result'))?.result
      ).toBeCloseTo(3.141592653589793);
      await db.closeAsync();
    });
  });

  describe('File system tests', () => {
    beforeAll(async () => {
      if (process.env.EXPO_OS !== 'web') {
        await FS.deleteAsync(FS.documentDirectory + 'SQLite', { idempotent: true });
        await FS.makeDirectoryAsync(FS.documentDirectory + 'SQLite', { intermediates: true });
      }
    });

    nativeIt(
      'should work with a downloaded .db file',
      async () => {
        const asset = await Asset.fromModule(require('../assets/asset-db.db')).downloadAsync();
        await FS.copyAsync({
          from: requireNotNull(asset.localUri),
          to: `${FS.documentDirectory}SQLite/downloaded.db`,
        });

        const db = await SQLite.openDatabaseAsync('downloaded.db');
        const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
        expect(results.length).toEqual(3);
        expect(results[0].j).toBeCloseTo(23.4);
        await db.closeAsync();
      },
      30000
    );

    it('should create and delete a database in file system', async () => {
      let db = await SQLite.openDatabaseAsync('test.db');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (name, k, j) VALUES ('Tim Duncan', 1, 23.4);
`);
      const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(1);
      await db.closeAsync();

      // Double check whether the data is persisted
      db = await SQLite.openDatabaseAsync('test.db');
      expect((await db.getAllAsync<UserEntity>('SELECT * FROM users')).length).toBe(1);
      await db.closeAsync();

      await SQLite.deleteDatabaseAsync('test.db');

      db = await SQLite.openDatabaseAsync('test.db');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
`);
      const results2 = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results2.length).toBe(0);
      await db.closeAsync();
    });

    nativeIt('should be able to recreate db from scratch by deleting file', async () => {
      let db = await SQLite.openDatabaseAsync('test.db');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (name, k, j) VALUES ('Tim Duncan', 1, 23.4);
`);
      let results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(1);
      await db.closeAsync();

      let fileInfo = await FS.getInfoAsync(`${FS.documentDirectory}SQLite/test.db`);
      expect(fileInfo.exists).toBeTruthy();
      await FS.deleteAsync(`${FS.documentDirectory}SQLite/test.db`);
      fileInfo = await FS.getInfoAsync(`${FS.documentDirectory}SQLite/test.db`);
      expect(fileInfo.exists).toBeFalsy();

      db = await SQLite.openDatabaseAsync('test.db');
      await db.execAsync(`
      DROP TABLE IF EXISTS users;
      CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
      `);
      results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(0);
      await db.runAsync('INSERT INTO users (name, k, j) VALUES (?, ?, ?)', 'Tim Duncan', 1, 23.4);
      results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(1);

      await db.closeAsync();
    });

    it('should support internal importDatabaseFromAssetAsync without using expo-file-system', async () => {
      await SQLite.importDatabaseFromAssetAsync('downloaded2.db', {
        assetId: require('../assets/asset-db.db'),
      });
      const db = await SQLite.openDatabaseAsync('downloaded2.db');
      const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toEqual(3);
      expect(results[0].j).toBeCloseTo(23.4);
      await db.closeAsync();
    }, 30000);

    it('should support sqlite db backup', async () => {
      const srcDb = await SQLite.openDatabaseAsync('test.db');
      await srcDb.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (name, k, j) VALUES ('Tim Duncan', 1, 23.4);
`);
      const destDb = await SQLite.openDatabaseAsync(':memory:');
      await SQLite.backupDatabaseAsync({
        sourceDatabase: srcDb,
        destDatabase: destDb,
      });
      const results = await destDb.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(1);
      await srcDb.closeAsync();
      await destDb.closeAsync();
    });
  });

  describe('Statements', () => {
    it('should maintain correct type of potentialy null bind parameters', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS nulling;
CREATE TABLE IF NOT EXISTS nulling (id INTEGER PRIMARY KEY NOT NULL, x NUMERIC, y NUMERIC);
`);
      await db.runAsync('INSERT INTO nulling (x, y) VALUES (?, ?)', [null, null]);
      const statement = await db.prepareAsync('INSERT INTO nulling (x, y) VALUES (?, ?)');
      await statement.executeAsync(null, null);
      await statement.finalizeAsync();

      const results = await db.getAllAsync<{ x: number | null; y: number | null }>(
        'SELECT * FROM nulling'
      );
      expect(results[0].x).toBeNull();
      expect(results[0].y).toBeNull();
      expect(results[1].x).toBeNull();
      expect(results[1].y).toBeNull();

      await db.closeAsync();
    });

    it('should support the `RETURNING` clause', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS customers;
CREATE TABLE customers (id PRIMARY KEY NOT NULL, name VARCHAR(255),email VARCHAR(255));
`);

      let statement = await db.prepareAsync(
        'INSERT INTO customers (id, name, email) VALUES (?, ?, ?) RETURNING name, email'
      );
      let result = await (
        await statement.executeAsync<any>(1, 'John Doe', 'john@example.com')
      ).getFirstAsync();
      await statement.finalizeAsync();
      expect(result.email).toBe('john@example.com');
      expect(result.name).toBe('John Doe');

      statement = await db.prepareAsync(
        'UPDATE customers SET name=$name, email=$email WHERE id=$id RETURNING name, email'
      );
      result = await (
        await statement.executeAsync<any>({
          $id: 1,
          $name: 'Jane Doe',
          $email: 'jane@example.com',
        })
      ).getFirstAsync();
      await statement.finalizeAsync();
      expect(result.email).toBe('jane@example.com');
      expect(result.name).toBe('Jane Doe');

      statement = await db.prepareAsync('DELETE from customers WHERE id=? RETURNING name, email');
      result = await (await statement.executeAsync<any>(1)).getFirstAsync();
      await statement.finalizeAsync();
      expect(result.email).toBe('jane@example.com');
      expect(result.name).toBe('Jane Doe');

      await db.closeAsync();
    });

    it('runAsync should return changes in RunResult', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      await db.runAsync('INSERT INTO users (name) VALUES (?), (?), (?)', [
        'name1',
        'name2',
        'name3',
      ]);
      let statement = await db.prepareAsync('DELETE FROM users WHERE name=?');
      let result = await statement.executeAsync('name1');
      expect(result.changes).toBe(1);
      await statement.finalizeAsync();

      statement = await db.prepareAsync('DELETE FROM users WHERE name=? OR name=?');
      result = await statement.executeAsync(['name2', 'name3']);
      expect(result.changes).toBe(2);
      await statement.finalizeAsync();

      // ensure deletion succeedeed
      expect((await db.getAllAsync('SELECT * FROM users')).length).toBe(0);

      await db.closeAsync();
    });

    it('should return correct rowsAffected value when deleting cascade', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.runAsync('PRAGMA foreign_keys = ON');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS posts;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
CREATE TABLE IF NOT EXISTS posts (post_id INTEGER PRIMARY KEY NOT NULL, content VARCHAR(64), userposted INTEGER, FOREIGN KEY(userposted) REFERENCES users(user_id) ON DELETE CASCADE);
`);

      await db.runAsync('INSERT INTO users (name) VALUES (?), (?), (?)', [
        'name1',
        'name2',
        'name3',
      ]);
      await db.runAsync('INSERT INTO posts (content, userposted) VALUES (?, ?), (?, ?), (?, ?)', [
        'post1',
        1,
        'post2',
        1,
        'post3',
        2,
      ]);

      let statement = await db.prepareAsync('DELETE FROM users WHERE name=?');
      let result = await statement.executeAsync('name1');
      expect(result.changes).toBe(1);
      await statement.finalizeAsync();

      statement = await db.prepareAsync('DELETE FROM users WHERE name=? OR name=?');
      result = await statement.executeAsync(['name2', 'name3']);
      expect(result.changes).toBe(2);
      await statement.finalizeAsync();

      // ensure deletion succeedeed
      expect((await db.getAllAsync('SELECT * FROM users')).length).toBe(0);
      expect((await db.getAllAsync('SELECT * FROM posts')).length).toBe(0);

      await db.runAsync('PRAGMA foreign_keys = OFF');
      await db.closeAsync();
    });

    it('should run a whole script with comments via execAsync', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
-- set up the table
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
/* seed it */
INSERT INTO users (user_id, name) VALUES (1, 'Tim Duncan');
-- done
`);
      const rows = await db.getAllAsync('SELECT * FROM users');
      expect(rows.length).toBe(1);
      await db.closeAsync();
    });

    it('should prepare a statement that follows a comment', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);
      const statement = await db.prepareAsync('-- pick everything\nSELECT * FROM users');
      expect(await statement.getColumnNamesAsync()).toEqual(['user_id', 'name']);
      await statement.finalizeAsync();
      await db.closeAsync();
    });

    it('should keep the database usable after empty SQL', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);
      // sqlite3_prepare_v2 returns SQLITE_OK with a null statement for these.
      // Without SQLITE_ENABLE_API_ARMOR, run() SIGSEGVs in clear_bindings.
      for (const source of ['\n', '   ', '-- nothing to run', ';']) {
        try {
          await db.runAsync(source);
        } catch {}
      }
      await db.runAsync("INSERT INTO users (name) VALUES ('ok')");
      expect((await db.getAllAsync('SELECT * FROM users')).length).toBe(1);
      await db.closeAsync();
    });

    it('should throw when accessing a finalized statement', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      const statement = await db.prepareAsync('INSERT INTO users (user_id, name) VALUES (?, ?)');
      await statement.finalizeAsync();
      let error = null;
      try {
        await statement.executeAsync(null, null);
      } catch (e) {
        error = e;
      }
      expect(String(error)).toMatch(/(Access to closed resource|Statement not found)/);
      await db.closeAsync();
    });

    nativeIt(
      'rejects a statement after finalization reports its earlier execution error',
      async () => {
        const db = await SQLite.openDatabaseAsync(':memory:', {
          useNewConnection: true,
        });
        try {
          await db.execAsync(
            'CREATE TABLE finalize_test (id INTEGER PRIMARY KEY); INSERT INTO finalize_test VALUES (1)'
          );
          const statement = await db.prepareAsync('INSERT INTO finalize_test VALUES (1)');
          let executionError = null;
          try {
            await statement.executeAsync();
          } catch (error) {
            executionError = error;
          }
          expect(String(executionError)).toMatch(/UNIQUE constraint failed/);

          // Finalize frees the native statement but returns the preceding constraint error.
          let finalizeError = null;
          try {
            await statement.finalizeAsync();
          } catch (error) {
            finalizeError = error;
          }
          expect(String(finalizeError)).toMatch(/UNIQUE constraint failed/);

          // Calling execute or finalize again must reject before touching the freed pointer.
          let reuseError = null;
          try {
            await statement.executeAsync();
          } catch (error) {
            reuseError = error;
          }
          expect(String(reuseError)).toMatch(/Access to closed resource/);
          expect(() => statement.finalizeSync()).toThrow();
          expect(await db.getFirstAsync('SELECT count(*) AS count FROM finalize_test')).toEqual({
            count: 1,
          });
        } finally {
          await db.closeAsync();
        }
      }
    );

    nativeIt('rejects a statement after synchronous finalization reports an error', () => {
      const db = SQLite.openDatabaseSync(':memory:', {
        useNewConnection: true,
      });
      try {
        db.execSync(
          'CREATE TABLE finalize_test (id INTEGER PRIMARY KEY); INSERT INTO finalize_test VALUES (1)'
        );
        const statement = db.prepareSync('INSERT INTO finalize_test VALUES (1)');
        expect(() => statement.executeSync()).toThrow();
        expect(() => statement.finalizeSync()).toThrow();
        expect(() => statement.executeSync()).toThrowError(/Access to closed resource/);
        expect(() => statement.finalizeSync()).toThrowError(/Access to closed resource/);
        expect(db.getFirstSync('SELECT count(*) AS count FROM finalize_test')).toEqual({
          count: 1,
        });
      } finally {
        db.closeSync();
      }
    });

    nativeIt('preserves constraint codes and details while other statements run', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:', {
        finalizeUnusedStatementsBeforeClosing: false,
      });
      try {
        await db.execAsync(
          'CREATE TABLE error_test(id INTEGER PRIMARY KEY); INSERT INTO error_test VALUES (1)'
        );
        const readers = await Promise.all(
          Array.from({ length: 16 }, () => db.prepareAsync('SELECT 1 UNION ALL SELECT 2'))
        );
        try {
          for (let attempt = 0; attempt < 200; attempt++) {
            const statement = await db.prepareAsync('INSERT INTO error_test VALUES (1)');
            let executionError: unknown;
            try {
              await statement.executeAsync();
            } catch (error) {
              executionError = error;
            }
            expect(String(executionError)).toMatch(
              /Error code 19: UNIQUE constraint failed: error_test.id/
            );
            // These native calls can replace the connection error between finalize() and error reporting.
            const reading = Promise.all(readers.map((reader) => reader.executeAsync()));
            let finalizeError: unknown;
            try {
              await statement.finalizeAsync();
            } catch (error) {
              finalizeError = error;
            }
            await reading;
            expect(String(finalizeError)).toMatch(
              /Error code 19: UNIQUE constraint failed: error_test.id/
            );
          }
        } finally {
          for (const reader of readers) await reader.finalizeAsync();
        }
      } finally {
        await db.closeAsync();
      }
    });

    it('should throw from getFirstAsync()/getAllAsync() if the cursor is not at the beginning', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (user_id, name, k, j) VALUES (1, 'Tim Duncan', 1, 23.4);
INSERT INTO users (user_id, name, k, j) VALUES (2, 'Manu Ginobili', 5, 72.8);
INSERT INTO users (user_id, name, k, j) VALUES (3, 'Nikhilesh Sigatapu', 7, 42.14);
`);

      for (const method of ['getFirstAsync', 'getAllAsync'] as const) {
        const statement = await db.prepareAsync('SELECT * FROM users ORDER BY j ASC');
        let error = null;
        try {
          const result = await statement.executeAsync<UserEntity>();
          await result.next();
          await result[method]();
        } catch (e) {
          error = e;
        } finally {
          await statement.finalizeAsync();
        }
        expect(String(error)).toMatch(/The SQLite cursor has been shifted/);

        const statement2 = await db.prepareAsync('SELECT * FROM users ORDER BY j ASC');
        error = null;
        try {
          const result2 = await statement2.executeAsync<UserEntity>();
          await result2.next();
          await result2.resetAsync();
          await result2[method]();
        } catch (e) {
          error = e;
        } finally {
          await statement2.finalizeAsync();
        }
        expect(error).toBeNull();
      }
      await db.closeAsync();
    });
  });

  describe('Statement parameters bindings', () => {
    let db: SQLite.SQLiteDatabase;

    beforeEach(async () => {
      db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (user_id, name, k, j) VALUES (1, 'Tim Duncan', 1, 23.4);
INSERT INTO users (user_id, name, k, j) VALUES (2, 'Manu Ginobili', 5, 72.8);
INSERT INTO users (user_id, name, k, j) VALUES (3, 'Nikhilesh Sigatapu', 7, 42.14);
`);
    });
    afterEach(async () => {
      await db.closeAsync();
    });

    it('should support async iterator', async () => {
      const results: UserEntity[] = [];
      const statement = await db.prepareAsync('SELECT * FROM users ORDER BY user_id DESC');
      const result = await statement.executeAsync<UserEntity>();
      for await (const row of result) {
        results.push(row);
      }
      await statement.finalizeAsync();
      expect(results.length).toBe(3);
      expect(results[0].name).toBe('Nikhilesh Sigatapu');
      expect(results[1].name).toBe('Manu Ginobili');
      expect(results[2].name).toBe('Tim Duncan');
    });

    it('should support variadic unnamed parameter binding', async () => {
      const statement = await db.prepareAsync('SELECT * FROM users WHERE name = ? AND k = ?');
      let result = await (
        await statement.executeAsync<UserEntity>('Tim Duncan', 1)
      ).getFirstAsync();
      expect(result).not.toBeNull();
      result = await (await statement.executeAsync<UserEntity>('Tim Duncan', -1)).getFirstAsync();
      expect(result).toBeNull();
      await statement.finalizeAsync();
    });

    it('should support array unnamed parameter binding', async () => {
      const statement = await db.prepareAsync('SELECT * FROM users WHERE name = ? AND k = ?');
      let result = await (
        await statement.executeAsync<UserEntity>(['Tim Duncan', 1])
      ).getFirstAsync();
      expect(result).not.toBeNull();

      result = await (await statement.executeAsync<UserEntity>(['Tim Duncan', -1])).getFirstAsync();
      expect(result).toBeNull();
      await statement.finalizeAsync();
    });

    it('should support array named parameter binding - $VVV', async () => {
      const statement = await db.prepareAsync('SELECT * FROM users WHERE name = $name AND k = $k');
      let result = await (
        await statement.executeAsync<UserEntity>({ $name: 'Tim Duncan', $k: 1 })
      ).getFirstAsync();
      expect(result).not.toBeNull();
      result = await (
        await statement.executeAsync<UserEntity>({ $name: 'Tim Duncan', $k: -1 })
      ).getFirstAsync();
      expect(result).toBeNull();
      await statement.finalizeAsync();
    });

    it('should support array named parameter binding - :VVV', async () => {
      const statement = await db.prepareAsync('SELECT * FROM users WHERE name = :name AND k = :k');
      let result = await (
        await statement.executeAsync<UserEntity>({ ':name': 'Tim Duncan', ':k': 1 })
      ).getFirstAsync();
      expect(result).not.toBeNull();
      result = await (
        await statement.executeAsync<UserEntity>({ ':name': 'Tim Duncan', ':k': -1 })
      ).getFirstAsync();
      expect(result).toBeNull();
      await statement.finalizeAsync();
    });

    it('should support array named parameter binding - @VVV', async () => {
      const statement = await db.prepareAsync('SELECT * FROM users WHERE name = @name AND k = @k');
      let result = await (
        await statement.executeAsync<UserEntity>({ '@name': 'Tim Duncan', '@k': 1 })
      ).getFirstAsync();
      expect(result).not.toBeNull();
      result = await (
        await statement.executeAsync<UserEntity>({ '@name': 'Tim Duncan', '@k': -1 })
      ).getFirstAsync();
      expect(result).toBeNull();
      await statement.finalizeAsync();
    });

    it('should support blob data with Uint8Array', async () => {
      await db.execAsync(`
  DROP TABLE IF EXISTS blobs;
  CREATE TABLE IF NOT EXISTS blobs (id INTEGER PRIMARY KEY NOT NULL, data BLOB);`);

      const blob = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
      await db.runAsync('INSERT INTO blobs (data) VALUES (?)', blob);

      const statement = await db.prepareAsync('SELECT * FROM blobs');
      const row = await (await statement.executeAsync<{ data: Uint8Array }>()).getFirstAsync();
      await statement.finalizeAsync();
      expect(row?.data).toEqual(blob);
      const row2 = db.getFirstSync<{ data: Uint8Array }>('SELECT * FROM blobs');
      expect(row2?.data).toEqual(blob);
    });
  });

  describe('withTransactionAsync', () => {
    let db: SQLite.SQLiteDatabase;

    afterEach(async () => {
      await db.closeAsync();
    });

    it('should report whether a transaction is active', async () => {
      db = await SQLite.openDatabaseAsync(':memory:');
      expect(await db.isInTransactionAsync()).toBe(false);
      await db.withTransactionAsync(async () => {
        expect(await db.isInTransactionAsync()).toBe(true);
      });
      expect(await db.isInTransactionAsync()).toBe(false);
    });

    it('should support async transaction', async () => {
      db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      async function fakeUserFetcher(userID: number) {
        switch (userID) {
          case 1: {
            return Promise.resolve('Tim Duncan');
          }
          case 2: {
            return Promise.resolve('Manu Ginobili');
          }
          case 3: {
            return Promise.resolve('Nikhilesh Sigatapu');
          }
          default: {
            return null;
          }
        }
      }

      const userName = await fakeUserFetcher(1);
      await db.withTransactionAsync(async () => {
        await db.runAsync('INSERT INTO users (name) VALUES (?)', [userName]);
        const result = await db.getFirstAsync<UserEntity>('SELECT * FROM users LIMIT 1');
        expect(result?.name).toEqual('Tim Duncan');
      });
    });

    it('should support Promise.all', async () => {
      db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      await db.withTransactionAsync(async () => {
        const statement = await db.prepareAsync('INSERT INTO users (name) VALUES (?)');
        await Promise.all([
          statement.executeAsync('aaa'),
          statement.executeAsync(['bbb']),
          statement.executeAsync('ccc'),
        ]);

        await statement.finalizeAsync();
        const result = await db.getFirstAsync<any>('SELECT COUNT(*) FROM users');
        expect(result['COUNT(*)']).toEqual(3);
      });
    });

    it('should rollback transaction when exception happens inside a transaction', async () => {
      db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
`);

      await db.runAsync('INSERT INTO users (name) VALUES (?)', ['aaa']);
      expect((await db.getFirstAsync<any>('SELECT COUNT(*) FROM users'))['COUNT(*)']).toBe(1);

      let error = null;
      try {
        await db.withTransactionAsync(async () => {
          await db.runAsync('INSERT INTO users (name) VALUES (?)', ['bbb']);
          await db.runAsync('INSERT INTO users (name) VALUES (?)', ['ccc']);
          // exeuting invalid sql statement will throw an exception
          await db.runAsync('INSERT2');
        });
      } catch (e) {
        error = e;
      }
      expect(error).not.toBeNull();

      expect((await db.getFirstAsync<any>('SELECT COUNT(*) FROM users'))['COUNT(*)']).toBe(1);
    });

    it('withTransactionAsync could possibly have other async queries interrupted inside the transaction', async () => {
      db = await SQLite.openDatabaseAsync('test.db');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
INSERT INTO users (name) VALUES ('aaa');
  `);

      const promise1 = db.withTransactionAsync(async () => {
        for (let i = 0; i < 10; ++i) {
          const result = await db?.getFirstAsync<{ name: string }>('SELECT name FROM users');
          if (result?.name !== 'aaa') {
            throw new Error(`Exception from promise1: Expected aaa but received ${result?.name}}`);
          }
          await db?.runAsync('UPDATE users SET name = ?', 'aaa');
          await delayAsync(200);
        }
      });

      const promise2 = new Promise(async (resolve, reject) => {
        try {
          await delayAsync(100);
          await db?.runAsync('UPDATE users SET name = ?', 'bbb');
          const result = await db?.getFirstAsync<{ name: string }>('SELECT name FROM users');
          if (result?.name !== 'bbb') {
            throw new Error(`Exception from promise2: Expected bbb but received ${result?.name}}`);
          }
          resolve(null);
        } catch (e) {
          reject(new Error(`Exception from promise2: ${String(e)}`));
        }
      });

      const [result1, result2] = await Promise.allSettled([promise1, promise2]);
      expect(result1.status).toBe('rejected');
      expect(result2.status).toBe('fulfilled');
      const error = (result1 as PromiseRejectedResult).reason;
      expect(String(error)).toMatch(/Exception from promise1: Expected aaa but received bbb/);
    });

    nativeIt(
      'withExclusiveTransactionAsync should execute a transaction atomically and abort other write query',
      async () => {
        db = await SQLite.openDatabaseAsync('test.db');
        await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64));
INSERT INTO users (name) VALUES ('aaa');
  `);

        const promise1 = db.withExclusiveTransactionAsync(async (txn) => {
          for (let i = 0; i < 10; ++i) {
            const result = await txn.getFirstAsync<{ name: string }>('SELECT name FROM users');
            if (result?.name !== 'aaa') {
              throw new Error(
                `Exception from promise1: Expected aaa but received ${result?.name}}`
              );
            }
            await txn.runAsync('UPDATE users SET name = ?', 'aaa');
            await delayAsync(200);
          }
        });

        const promise2 = new Promise(async (resolve, reject) => {
          try {
            await delayAsync(100);
            await db?.runAsync('UPDATE users SET name = ?', 'bbb');
            const result = await db?.getFirstAsync<{ name: string }>('SELECT name FROM users');
            if (result?.name !== 'bbb') {
              throw new Error(
                `Exception from promise2: Expected bbb but received ${result?.name}}`
              );
            }
            resolve(null);
          } catch (e) {
            reject(new Error(`Exception from promise2: ${String(e)}`));
          }
        });

        const [result1, result2] = await Promise.allSettled([promise1, promise2]);
        expect(result1.status).toBe('fulfilled');
        expect(result2.status).toBe('rejected');
        const error = (result2 as PromiseRejectedResult).reason;
        expect(String(error)).toMatch(/Exception from promise2:[\s\S]*database is locked/);
      }
    );
  });

  describe('Synchronous calls', () => {
    // Opened in `beforeEach` before every spec in this suite.
    let db!: SQLite.SQLiteDatabase;

    beforeEach(() => {
      db = SQLite.openDatabaseSync(':memory:');
      db.execSync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (user_id, name, k, j) VALUES (1, 'Tim Duncan', 1, 23.4);
INSERT INTO users (user_id, name, k, j) VALUES (2, 'Manu Ginobili', 5, 72.8);
INSERT INTO users (user_id, name, k, j) VALUES (3, 'Nikhilesh Sigatapu', 7, 42.14);
`);
    });

    afterEach(() => {
      db.closeSync();
    });

    it('Basic CRUD', () => {
      const result = db.runSync('INSERT INTO users (name, k, j) VALUES (?, ?, ?)', 'aaa', 1, 2.3);
      expect(result.changes).toBe(1);
      expect(result.lastInsertRowId > 0).toBeTruthy();
      expect(db.getAllSync<UserEntity>('SELECT * FROM users').length).toBe(4);
      expect(
        db.getFirstSync<UserEntity>('SELECT * FROM users WHERE name = ?', 'aaa')
      ).not.toBeNull();

      db.runSync('UPDATE users SET name = ? WHERE name = ?', 'bbb', 'aaa');
      expect(db.getFirstSync<UserEntity>('SELECT * FROM users WHERE name = ?', 'aaa')).toBeNull();
      expect(
        db.getFirstSync<UserEntity>('SELECT * FROM users WHERE name = ?', 'bbb')
      ).not.toBeNull();

      db.runSync('DELETE FROM users WHERE name = ?', 'bbb');
      expect(db.getFirstSync<UserEntity>('SELECT * FROM users WHERE name = ?', 'bbb')).toBeNull();
      expect(db.getAllSync<UserEntity>('SELECT * FROM users').length).toBe(3);
    });

    it('eachSync should return iterable', () => {
      const results: UserEntity[] = [];
      const statement = db.prepareSync('SELECT * FROM users ORDER BY user_id DESC');
      const result = statement.executeSync<UserEntity>();
      for (const row of result) {
        results.push(row);
      }
      statement.finalizeSync();
      expect(results.length).toBe(3);
      expect(results[0].name).toBe('Nikhilesh Sigatapu');
      expect(results[1].name).toBe('Manu Ginobili');
      expect(results[2].name).toBe('Tim Duncan');
    });

    it('withTransactionSync should commit changes', () => {
      db.withTransactionSync(() => {
        db?.runSync('INSERT INTO users (name, k, j) VALUES (?, ?, ?)', 'aaa', 1, 2.3);
      });
      const results = db.getAllSync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(4);
    });

    it('withTransactionSync should rollback changes when exceptions happen', () => {
      expect(() => {
        db?.withTransactionSync(() => {
          db?.runSync('DELETE FROM users');
          throw new Error('Exception inside transaction');
        });
      }).toThrow();

      const results = db.getAllSync<UserEntity>('SELECT * FROM users');
      expect(results.length > 0).toBe(true);
    });
  });

  describe('onDatabaseChange', () => {
    it('should emit onDatabaseChange event when `enableChangeListener` is true', async () => {
      const db = await SQLite.openDatabaseAsync('test.db', { enableChangeListener: true });
      await db.execAsync(`
DROP TABLE IF EXISTS foo;
CREATE TABLE foo (a INTEGER PRIMARY KEY NOT NULL, b INTEGER);
`);

      let resolveChange!: () => void;
      const waitChangePromise = new Promise<void>((resolve) => {
        resolveChange = () => resolve();
      });
      const databaseChangeListener = SQLite.addDatabaseChangeListener(
        ({ databaseName, databaseFilePath, tableName, rowId }) => {
          expect(databaseName).toEqual('main');
          expect(path.basename(databaseFilePath)).toEqual('test.db');
          expect(tableName).toEqual('foo');
          expect(rowId).toBeDefined();
          resolveChange();
        }
      );

      const delayedInsertPromise = new Promise((resolve) => setTimeout(resolve, 0)).then(() =>
        db.runAsync('INSERT INTO foo (a, b) VALUES (?, ?)', 1, 2)
      );

      await Promise.all([waitChangePromise, delayedInsertPromise]);

      await db.closeAsync();
      databaseChangeListener.remove();
    }, 10000);
  });

  nativeDescribe('Interrupt', () => {
    const longQuery = `WITH RECURSIVE numbers(n) AS (
      VALUES(1) UNION ALL SELECT n + 1 FROM numbers WHERE n < 10000000
    ) SELECT sum(n) FROM numbers`;

    it('interrupts a running query and leaves the connection usable', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
      try {
        // Repeat until the operation settles so the test also covers a query queued by the bridge.
        const timer = setInterval(() => db.interruptSync(), 10);
        let error = null;
        try {
          await db.execAsync(longQuery);
        } catch (e) {
          error = e;
        } finally {
          clearInterval(timer);
        }
        expect(String(error)).toMatch(/interrupted/);
        expect(await db.getFirstAsync('SELECT 42 AS value')).toEqual({ value: 42 });
      } finally {
        await db.closeAsync();
      }
    });

    it('rolls back the entire transaction when a write is interrupted', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
      try {
        await db.execAsync(
          'CREATE TABLE interrupt_test (value); BEGIN; INSERT INTO interrupt_test VALUES (1)'
        );
        const timer = setInterval(() => db.interruptSync(), 10);
        let error = null;
        try {
          await db.execAsync('INSERT INTO interrupt_test ' + longQuery);
        } catch (e) {
          error = e;
        } finally {
          clearInterval(timer);
        }
        expect(String(error)).toMatch(/interrupted/);
        expect(await db.isInTransactionAsync()).toBe(false);
        expect(await db.getFirstAsync('SELECT count(*) AS count FROM interrupt_test')).toEqual({
          count: 0,
        });
        await db.execAsync('INSERT INTO interrupt_test VALUES (42)');
        expect(await db.getFirstAsync('SELECT * FROM interrupt_test')).toEqual({ value: 42 });
      } finally {
        await db.closeAsync();
      }
    });

    for (const exclusive of [false, true]) {
      it(`preserves interruption errors in ${exclusive ? 'exclusive' : 'regular'} transaction helpers`, async () => {
        // The exclusive helper opens another connection, so both must use the same file.
        const databaseName = `interrupt-transaction-${exclusive}.db`;
        const db = await SQLite.openDatabaseAsync(databaseName, { useNewConnection: true });
        try {
          await db.execAsync(
            'DROP TABLE IF EXISTS interrupt_test; CREATE TABLE interrupt_test (value)'
          );
          const write = async (txn: SQLite.SQLiteDatabase) => {
            await txn.execAsync('INSERT INTO interrupt_test VALUES (1)');
            const timer = setInterval(() => txn.interruptSync(), 10);
            try {
              await txn.execAsync('INSERT INTO interrupt_test ' + longQuery);
            } finally {
              // Stop interrupting before the helper rolls back or closes its connection.
              clearInterval(timer);
            }
          };
          let error = null;
          try {
            if (exclusive) {
              await db.withExclusiveTransactionAsync(write);
            } else {
              await db.withTransactionAsync(() => write(db));
            }
          } catch (e) {
            error = e;
          }
          expect(String(error)).toMatch(/interrupted/);
          expect(await db.isInTransactionAsync()).toBe(false);
          expect(await db.getFirstAsync('SELECT count(*) AS count FROM interrupt_test')).toEqual({
            count: 0,
          });
          await db.execAsync('INSERT INTO interrupt_test VALUES (42)');
          expect(await db.getFirstAsync('SELECT * FROM interrupt_test')).toEqual({ value: 42 });
        } finally {
          await db.closeAsync();
          await SQLite.deleteDatabaseAsync(databaseName);
        }
      });
    }

    it('does nothing while idle and rejects a closed connection', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
      try {
        db.interruptSync();
        expect(await db.getFirstAsync('SELECT 42 AS value')).toEqual({ value: 42 });
      } finally {
        await db.closeAsync();
      }
      expect(() => db.interruptSync()).toThrowError(/Access to closed resource/);
    });
  });

  describe('Error handling', () => {
    nativeIt(
      'automatic cleanup invalidates statement wrappers, including column metadata',
      async () => {
        const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
        const statement = await db.prepareAsync('SELECT 42 AS value');
        await db.closeAsync();

        // Column metadata has no database argument; the statement itself must reject access.
        expect(() => statement.getColumnNamesSync()).toThrowError(/Access to closed resource/);
        const results = await Promise.allSettled([
          statement.getColumnNamesAsync(),
          statement.executeAsync(),
          statement.finalizeAsync(),
        ]);
        for (const result of results) {
          expect(result.status).toBe('rejected');
          if (result.status === 'rejected') {
            expect(String(result.reason)).toMatch(/Access to closed resource/);
          }
        }
      }
    );

    nativeIt(
      'automatic cleanup closes a database after JavaScript releases a statement',
      async () => {
        const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
        const statement = await db.prepareAsync('SELECT 1');
        const retainedStatement = await db.prepareAsync('SELECT 2');

        // Explicit release invokes sharedObjectDidRelease, just like collection of the JS wrapper.
        // SQLiteStatement hides the native SharedObject, so access it directly for this regression.
        (statement['nativeStatement'] as unknown as InstanceType<typeof SharedObject>).release();
        await db.closeAsync();

        expect(() => db.execSync('SELECT 1')).toThrowError(/Access to closed resource/);
        expect(() => retainedStatement.getColumnNamesSync()).toThrowError(
          /Access to closed resource/
        );
      }
    );

    nativeIt('concurrent finalization rejects the second call safely', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
      try {
        const statement = await db.prepareAsync('SELECT 1');
        const results = await Promise.allSettled([
          statement.finalizeAsync(),
          statement.finalizeAsync(),
        ]);
        expect(results.filter((result) => result.status === 'fulfilled').length).toBe(1);
        expect(results.filter((result) => result.status === 'rejected').length).toBe(1);
        expect(await db.getFirstAsync('SELECT 42 AS value')).toEqual({ value: 42 });
      } finally {
        await db.closeAsync();
      }
    });

    nativeIt('closing a database settles the calls that are still running', async () => {
      // The calls race with the close, so repeat the round to hit the overlap.
      for (let round = 0; round < 50; round++) {
        const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
        const execMany = () => Array.from({ length: 30 }, () => db.execAsync('SELECT 1'));
        const before = execMany();
        const closing = db.closeAsync();
        const calls = [...before, ...execMany()];

        for (const result of await Promise.allSettled(calls)) {
          if (result.status === 'rejected') {
            expect(String(result.reason)).toMatch(/Access to closed resource/);
          }
        }
        await closing;
        expect(() => db.execSync('SELECT 1')).toThrowError(/Access to closed resource/);
      }
    });

    it('finalizeUnusedStatementsBeforeClosing should close all unclosed statements', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.prepareAsync('SELECT sqlite_version()');

      let error = null;
      try {
        await db.closeAsync();
      } catch (e) {
        error = e;
      }
      expect(error).toBeNull();
    });

    it('disable finalizeUnusedStatementsBeforeClosing should have unclosed statements error when closing db', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:', {
        finalizeUnusedStatementsBeforeClosing: false,
      });
      const statement = await db.prepareAsync('SELECT sqlite_version()');
      try {
        let error = null;
        try {
          await db.closeAsync();
        } catch (e) {
          error = e;
        }
        expect(String(error)).toMatch(/unable to close due to unfinalized statements/);
      } finally {
        await statement.finalizeAsync();
        await db.closeAsync();
      }
    });

    for (const useNewConnection of [false, true]) {
      it(
        'can clean up and retry a failed close (useNewConnection=' + useNewConnection + ')',
        async () => {
          const options = {
            useNewConnection,
            finalizeUnusedStatementsBeforeClosing: false,
          };
          const databaseName = ':memory:';
          const db = await SQLite.openDatabaseAsync(databaseName, options);
          await db.execAsync(
            'DROP TABLE IF EXISTS close_test; CREATE TABLE close_test (value); INSERT INTO close_test VALUES (42)'
          );
          const statement = await db.prepareAsync('SELECT * FROM close_test');
          try {
            // A failed close must neither consume a reference nor silently succeed on retry.
            for (let attempt = 0; attempt < 2; attempt++) {
              let error = null;
              try {
                await db.closeAsync();
              } catch (e) {
                error = e;
              }
              expect(String(error)).toMatch(/unable to close due to unfinalized statements/);
            }
            expect(await db.getFirstAsync('SELECT * FROM close_test')).toEqual({
              value: 42,
            });

            if (!useNewConnection) {
              const sharedDb = await SQLite.openDatabaseAsync(databaseName, options);
              try {
                // Reopening must reuse the still-open database, not create an empty one.
                expect(await sharedDb.getFirstAsync('SELECT * FROM close_test')).toEqual({
                  value: 42,
                });
              } finally {
                await sharedDb.closeAsync();
              }
            }
          } finally {
            await statement.finalizeAsync();
            await db.closeAsync();
          }
          // Android used to remove the cache entry on failure, making the retry a no-op.
          expect(() => db.execSync('SELECT 1')).toThrow();
        }
      );
    }

    it('can clean up and retry a failed synchronous close', () => {
      const db = SQLite.openDatabaseSync(':memory:', {
        useNewConnection: true,
        finalizeUnusedStatementsBeforeClosing: false,
      });
      const statement = db.prepareSync('SELECT 1');
      try {
        expect(() => db.closeSync()).toThrow();
        expect(db.getFirstSync('SELECT 42 AS value')).toEqual({ value: 42 });
      } finally {
        statement.finalizeSync();
        db.closeSync();
      }
      expect(() => db.execSync('SELECT 1')).toThrow();
    });

    it('can finalize a statement after closing its handle to a shared connection', async () => {
      const options = { finalizeUnusedStatementsBeforeClosing: false };
      const db = await SQLite.openDatabaseAsync(':memory:', options);
      const sharedDb = await SQLite.openDatabaseAsync(':memory:', options);
      const statement = await sharedDb.prepareAsync('SELECT 1');
      await sharedDb.closeAsync();
      await statement.finalizeAsync();
      await db.closeAsync();
    });
  });

  describe('Virtual tables', () => {
    for (const moduleName of ['fts5', 'fts4']) {
      it(`should close a ${moduleName} database after the query is finalized`, async () => {
        const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
        await db.execAsync(`
          CREATE VIRTUAL TABLE fts_probe USING ${moduleName}(body);
          INSERT INTO fts_probe(body) VALUES ('hello world');
        `);
        expect(
          await db.getFirstAsync("SELECT rowid AS id FROM fts_probe WHERE fts_probe MATCH 'hello'")
        ).toEqual({ id: 1 });
        await db.closeAsync();
      });

      it(`should close a ${moduleName} database while a query statement is still open`, async () => {
        const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
        await db.execAsync(`
            CREATE VIRTUAL TABLE fts_probe USING ${moduleName}(body);
            INSERT INTO fts_probe(body) VALUES ('hello world');
          `);
        const statement = await db.prepareAsync(
          "SELECT rowid FROM fts_probe WHERE fts_probe MATCH 'hello'"
        );
        await db.closeAsync();
        expect(() => statement.getColumnNamesSync()).toThrowError(
          /Access to closed resource|Statement not found/
        );
      });
    }
  });

  describe('Database - serialize / deserialize', () => {
    it('serialize / deserialize in between should keep the data', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (user_id, name, k, j) VALUES (1, 'Tim Duncan', 1, 23.4);
INSERT INTO users (user_id, name, k, j) VALUES (2, 'Manu Ginobili', 5, 72.8);
INSERT INTO users (user_id, name, k, j) VALUES (3, 'Nikhilesh Sigatapu', 7, 42.14);
`);

      const serialized = await db.serializeAsync();
      await db.closeAsync();
      const db2 = await SQLite.deserializeDatabaseAsync(serialized);

      const result = await db2.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(result.length).toBe(3);
      await db2.closeAsync();
    });
  });

  describe('SQLCipher', () => {
    const isSQLCipherSupported = checkIsSQLCipherSupportedSync();
    const scopedIt = isSQLCipherSupported ? it : t.xit;

    beforeAll(async () => {
      if (!isSQLCipherSupported) {
        return;
      }
      await SQLite.deleteDatabaseAsync('testcipher.db').catch(() => {});

      const db = await SQLite.openDatabaseAsync('testcipher.db');
      await db.execAsync(`PRAGMA key = 'testkey'`);

      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
`);
      const statement = await db.prepareAsync('INSERT INTO users (name, k, j) VALUES (?, ?, ?)');
      await statement.executeAsync('Tim Duncan', 1, 23.4);
      await statement.executeAsync(['Manu Ginobili', 5, 72.8]);
      await statement.executeAsync(['Nikhilesh Sigatapu', 7, 42.14]);
      await statement.finalizeAsync();
      await db.closeAsync();
    });

    scopedIt('should open a database with a password', async () => {
      const db = await SQLite.openDatabaseAsync('testcipher.db');
      await db.execAsync(`PRAGMA key = 'testkey'`);
      const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(3);
      await db.closeAsync();
    });

    scopedIt('should throw when executing with wrong password', async () => {
      const db = await SQLite.openDatabaseAsync('testcipher.db');
      let error = null;
      try {
        await db.getAllAsync<UserEntity>('SELECT * FROM users');
      } catch (e) {
        error = e;
      } finally {
        await db.closeAsync();
      }
      expect(error).not.toBeNull();
    });
  });

  nativeDescribe('Custom path', () => {
    beforeAll(async () => {
      const dir = FS.cacheDirectory + 'SQLite';

      await FS.deleteAsync(dir, { idempotent: true });
      await FS.makeDirectoryAsync(dir, { intermediates: true });
    });

    it('should create and delete a database in the cache directory', async () => {
      const dbDirectory = FS.cacheDirectory + 'SQLite';
      const dbUri = dbDirectory + '/test.db';

      const db = await SQLite.openDatabaseAsync('test.db', {}, dbDirectory);
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (name, k, j) VALUES ('Tim Duncan', 1, 23.4);
`);
      const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(1);
      await db.closeAsync();

      let fileInfo = await FS.getInfoAsync(dbUri);
      expect(fileInfo.exists).toBeTruthy();

      await SQLite.deleteDatabaseAsync('test.db', dbDirectory);
      fileInfo = await FS.getInfoAsync(dbUri);
      expect(fileInfo.exists).toBeFalsy();
    });
  });

  describe('SQLiteStorage parallel test', () => {
    const STORAGE_NAME = 'TestStorage';
    afterAll(async () => {
      await FS.deleteAsync(FS.documentDirectory + STORAGE_NAME, { idempotent: true });
    });

    it('should support parallel operations for both async and sync calls', async () => {
      const storage = new SQLiteStorage(STORAGE_NAME);
      const promises = [
        (async () => {
          await delayAsync(10);
          await storage.setItemAsync('async-key1', '1');
        })(),
        (async () => {
          await delayAsync(10);
          await storage.setItemAsync('async-key2', '2');
        })(),
        (async () => {
          await delayAsync(10);
          storage.setItemSync('sync-key1', '3');
        })(),
        (async () => {
          await delayAsync(10);
          storage.setItemSync('sync-key2', '4');
        })(),
        storage.setItemAsync('async-key3', '5'),
        Promise.resolve().then(() => storage.setItemSync('sync-key3', '6')),
      ];
      await Promise.all(promises);
      const keys = await storage.getAllKeysAsync();
      expect(keys.length).toBe(6);
      await storage.clearAsync();
      await storage.closeAsync();
    });
  });

  addSessionExtensionTestSuiteAsync({
    describe,
    expect,
    it,
    beforeAll,
    beforeEach,
    afterAll,
    afterEach,
    ...t,
  });
  addAppleAppGroupsTestSuiteAsync({
    describe,
    expect,
    it,
    beforeAll,
    beforeEach,
    afterAll,
    afterEach,
    ...t,
  });
  addExtensionTestSuiteAsync({
    describe,
    expect,
    it,
    beforeAll,
    beforeEach,
    afterAll,
    afterEach,
    ...t,
  });
}

function addSessionExtensionTestSuiteAsync({
  describe,
  expect,
  it,
  beforeEach,
  ...t
}: JasmineInterface) {
  describe('Session Extension', () => {
    // Referenced from: https://github.com/livestorejs/wa-sqlite-build-env/blob/main/test/session-ext.ts

    function randomVerb() {
      const verbs = [
        'Buy',
        'Clean',
        'Cook',
        'Fix',
        'Learn',
        'Make',
        'Organize',
        'Plan',
        'Read',
        'Write',
        'Call',
        'Email',
        'Meet',
        'Visit',
        'Attend',
        'Prepare',
        'Review',
        'Study',
        'Practice',
        'Exercise',
        'Paint',
        'Draw',
        'Create',
        'Design',
        'Build',
        'Repair',
        'Update',
        'Finish',
        'Start',
        'Schedule',
      ];
      return verbs[Math.floor(Math.random() * verbs.length)];
    }

    function randomThing() {
      const things = [
        'groceries',
        'car',
        'dinner',
        'leaky faucet',
        'new skill',
        'cake',
        'closet',
        'vacation',
        'book',
        'essay',
        'friend',
        'client',
        'colleague',
        'grandma',
        'conference',
        'presentation',
        'report',
        'exam',
        'instrument',
        'workout routine',
        'bedroom',
        'portrait',
        'website',
        'furniture',
        'birdhouse',
        'bike',
        'software',
        'project',
        'business plan',
        'appointment',
      ];
      return things[Math.floor(Math.random() * things.length)];
    }

    function randomTodo() {
      return `${randomVerb()} ${randomThing()}`;
    }

    it('should support rollback session', async () => {
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.execAsync(`
CREATE TABLE todo (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, group_id INTEGER, counter INTEGER);
INSERT INTO todo (title, group_id, counter) VALUES ('initial todo', 1, 0);
`);

      interface TodoEntity {
        id: number;
        title: string;
        group_id: number;
        counter: number;
      }

      async function newSessionAsync(groupId: number): Promise<SQLite.SQLiteSession> {
        const session = await db.createSessionAsync('main');
        await session.attachAsync(null);
        return session;
      }

      async function newTodoAsync(sessions: SQLite.SQLiteSession[], groupId: number) {
        const session = sessions[groupId];
        await session.enableAsync(true);
        await db.runAsync('INSERT INTO todo (title, group_id, counter) VALUES (?, ?, ?)', [
          randomTodo(),
          groupId,
          0,
        ]);
        await session.enableAsync(false);
      }

      async function rewindSessionAsync(sessions: SQLite.SQLiteSession[], groupId: number) {
        const session = sessions[groupId];
        await session.enableAsync(true);
        const changeset = await session.createChangesetAsync();
        const invertedChangeset = await session.invertChangesetAsync(changeset);
        await session.applyChangesetAsync(invertedChangeset);
      }

      const initialResults = await db.getAllAsync<TodoEntity>('SELECT * FROM todo');
      expect(initialResults.length).toBe(1);

      const groupIds = [0, 1, 2];
      const sessions = await Promise.all(groupIds.map(newSessionAsync));
      for (const groupId of groupIds) {
        await newTodoAsync(sessions, groupId);
      }

      const checkpoint1Results = await db.getAllAsync<TodoEntity>('SELECT * FROM todo');
      expect(checkpoint1Results.length).toBe(4);

      // extra update bound to session 2
      const session2 = sessions[2];
      await session2.enableAsync(true);
      await db.runAsync('UPDATE todo SET title = ?, counter = counter + 3 WHERE id = ?', [
        'updated todo in session 2',
        1,
      ]);
      await session2.enableAsync(false);

      // extra update bound to session 1
      const session1 = sessions[1];
      await session1.enableAsync(true);
      await db.runAsync('UPDATE todo SET title = ?, counter = counter + 1 WHERE id = ?', [
        'updated todo in session 1',
        1,
      ]);
      await session1.enableAsync(false);

      const checkpoint2Results = await db.getAllAsync<TodoEntity>('SELECT * FROM todo');
      expect(checkpoint2Results.find((entity) => entity?.id === 1)?.title).toBe(
        'updated todo in session 1'
      );

      // rewind session 0
      await rewindSessionAsync(sessions, 0);
      const checkpoint3Results = await db.getAllAsync<TodoEntity>('SELECT * FROM todo');
      // reverted: newTodoAsync(groupId=0)
      expect(checkpoint3Results.length).toEqual(3);
      expect(checkpoint3Results.find((entity) => entity?.group_id === 0)).toBeUndefined();

      // rewind session 1
      await rewindSessionAsync(sessions, 1);
      const checkpoint4Results = await db.getAllAsync<TodoEntity>('SELECT * FROM todo');
      // reverted: newTodoAsync(groupId=1) + updated title
      expect(checkpoint4Results.length).toEqual(2);
      expect(checkpoint4Results.find((entity) => entity?.id === 1)?.title).toBe(
        'updated todo in session 2'
      );

      // rewind session 2
      await rewindSessionAsync(sessions, 2);
      const checkpoint5Results = await db.getAllAsync<TodoEntity>('SELECT * FROM todo');
      // reverted as intial state
      expect(checkpoint5Results.length).toEqual(1);
      expect(checkpoint5Results).toEqual(initialResults);

      await Promise.all(sessions.map((session) => session.closeAsync()));
      await db.closeAsync();
    });
  });
}

function addAppleAppGroupsTestSuiteAsync({
  describe,
  expect,
  it,
  beforeEach,
  ...t
}: JasmineInterface) {
  let Paths: typeof import('expo-file-system').Paths | null = null;
  try {
    Paths = require('expo-file-system').Paths as typeof import('expo-file-system').Paths;
  } catch {}
  const sharedContainerRoot = Paths ? Object.values(Paths.appleSharedContainers)?.[0] : null;
  const sharedContainerDir = sharedContainerRoot ? sharedContainerRoot.uri + 'SQLite' : null;
  const scopedIt = sharedContainerDir ? it : t.xit;

  describe('iOS App Group', () => {
    beforeEach(async () => {
      if (sharedContainerDir) {
        await FS.deleteAsync(sharedContainerDir, { idempotent: true });
        await FS.makeDirectoryAsync(sharedContainerDir, { intermediates: true });
      }
      await FS.deleteAsync(FS.documentDirectory + 'SQLite', { idempotent: true });
      await FS.makeDirectoryAsync(FS.documentDirectory + 'SQLite', { intermediates: true });
    });

    scopedIt('should create and delete a database in a shared container', async () => {
      const containerDir = requireNotNull(sharedContainerDir);
      const dbUri = containerDir + '/test.db';

      const db = await SQLite.openDatabaseAsync('test.db', {}, containerDir);
      await db.execAsync(`
DROP TABLE IF EXISTS users;
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY NOT NULL, name VARCHAR(64), k INT, j REAL);
INSERT INTO users (name, k, j) VALUES ('Tim Duncan', 1, 23.4);
`);
      const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
      expect(results.length).toBe(1);
      await db.closeAsync();

      let fileInfo = await FS.getInfoAsync(dbUri);
      expect(fileInfo.exists).toBeTruthy();

      await SQLite.deleteDatabaseAsync('test.db', containerDir);
      fileInfo = await FS.getInfoAsync(dbUri);
      expect(fileInfo.exists).toBeFalsy();
    });

    scopedIt(
      'should support internal importDatabaseFromAssetAsync without using expo-file-system',
      async () => {
        const containerDir = requireNotNull(sharedContainerDir);
        await SQLite.importDatabaseFromAssetAsync(
          'test.db',
          { assetId: require('../assets/asset-db.db') },
          containerDir
        );
        const db = await SQLite.openDatabaseAsync('test.db', {}, containerDir);
        const results = await db.getAllAsync<UserEntity>('SELECT * FROM users');
        expect(results.length).toEqual(3);
        expect(results[0].j).toBeCloseTo(23.4);
        await db.closeAsync();
      }
    );
  });
}

function addExtensionTestSuiteAsync({ describe, expect, it, beforeEach, ...t }: JasmineInterface) {
  const vecExt = SQLite.bundledExtensions['sqlite-vec'];
  const scopedIt = vecExt ? it : t.xit;

  describe('Extensions', () => {
    scopedIt('should load sqlite-vec extension', async () => {
      const ext = requireNotNull(vecExt);
      const db = await SQLite.openDatabaseAsync(':memory:');
      await db.loadExtensionAsync(ext.libPath, ext.entryPoint);
      // Example from https://github.com/asg017/sqlite-vec?#sample-usage
      await db.execAsync(`
create virtual table vec_examples using vec0(
  sample_embedding float[8]
);

-- vectors can be provided as JSON or in a compact binary format
insert into vec_examples(rowid, sample_embedding)
  values
    (1, '[-0.200, 0.250, 0.341, -0.211, 0.645, 0.935, -0.316, -0.924]'),
    (2, '[0.443, -0.501, 0.355, -0.771, 0.707, -0.708, -0.185, 0.362]'),
    (3, '[0.716, -0.927, 0.134, 0.052, -0.669, 0.793, -0.634, -0.162]'),
    (4, '[-0.710, 0.330, 0.656, 0.041, -0.990, 0.726, 0.385, -0.958]');
`);

      const rows = await db.getAllAsync<{ rowid: number; distance: number }>(`
-- KNN style query
select
  rowid,
  distance
from vec_examples
where sample_embedding match '[0.890, 0.544, 0.825, 0.961, 0.358, 0.0196, 0.521, 0.175]'
order by distance
limit 2;
`);
      expect(rows.length).toBe(2);
      expect(rows[0].rowid).toBe(2);
      expect(rows[0].distance).toBeCloseTo(2.3868);
      expect(rows[1].rowid).toBe(1);
      expect(rows[1].distance).toBeCloseTo(2.3897);
      await db.closeAsync();
    });
  });
}

async function delayAsync(timeMs: number) {
  return new Promise((resolve) => setTimeout(resolve, timeMs));
}

function checkIsSQLCipherSupportedSync(): boolean {
  if (process.env.EXPO_OS === 'web') {
    return false;
  }
  const db = SQLite.openDatabaseSync(':memory:');
  const isSQLCipher = db.getFirstSync('PRAGMA cipher_version') != null;
  db.closeSync();
  return isSQLCipher;
}
