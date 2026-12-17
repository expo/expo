'use strict';
import { Asset } from 'expo-asset';
import Constants from 'expo-constants';
import { File, Directory, Paths, FileMode, type FileDigestAlgorithm } from 'expo-file-system';
import * as FS from 'expo-file-system/legacy';
import { fetch } from 'expo/fetch';
import { Platform } from 'react-native';

import type { JasmineInterface } from '../types';
import { gateOnHostAsync } from '../utils/HostReachability';
import { requireNotNull } from '../utils/requireNotNull';

export const name = 'FileSystem';
const shouldSkipTestsRequiringPermissions = true;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(condition: () => boolean, timeoutMs: number = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition() && Date.now() < deadline) {
    await delay(50);
  }
}

export async function test({ describe, expect, it, ...t }: JasmineInterface) {
  const httpbin = await gateOnHostAsync(
    { describe, it, pending: t.pending },
    'https://httpbin.io/get'
  );
  const describeWithPermissions = shouldSkipTestsRequiringPermissions ? t.xdescribe : describe;

  const testDirectory = FS.documentDirectory + 'tests/';
  const watcherDirectory = new Directory(Paths.cache, 'watcher-tests');
  t.beforeEach(async () => {
    try {
      await FS.makeDirectoryAsync(testDirectory);
    } catch {}
    watcherDirectory.create({ idempotent: true, intermediates: true });
  });
  t.afterEach(async () => {
    try {
      await FS.deleteAsync(testDirectory);
    } catch {}
    if (watcherDirectory.exists) {
      watcherDirectory.delete();
    }
  });
  describe('FileSystem', () => {
    if (Constants.appOwnership === 'expo') {
      describe('managed workflow', () => {
        it('throws out-of-scope exceptions', async () => {
          expect(() => {
            new File(Paths.document, '..', 'file.txt').create();
          }).toThrow();
          expect(() => {
            new File(Paths.document, '..', 'file.txt').textSync();
          }).toThrow();
          expect(() => {
            new File(Paths.document, '..', 'file.txt').copySync(
              new File(Paths.document, 'file.txt')
            );
          }).toThrow();
        });
      });
    }

    describeWithPermissions('picker operations', () => {
      let originalTimeout: number;
      t.beforeAll(async () => {
        originalTimeout = t.jasmine.DEFAULT_TIMEOUT_INTERVAL;
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout * 10;
      });
      t.afterAll(() => {
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
      });

      if (Platform.OS === 'android') {
        it('Supports some operations on SAF directories', async () => {
          const safDirectory = await Directory.pickDirectoryAsync();

          safDirectory.list().forEach((sd) => {
            sd.delete();
          });
          expect(safDirectory.list().length).toBe(0);

          safDirectory.createFile('newFile', 'text/plain');
          expect(safDirectory.list().length).toBe(1);

          safDirectory.list().forEach((sd) => {
            sd.delete();
          });
          expect(safDirectory.list().length).toBe(0);

          const file = safDirectory.createFile('newFile', 'text/plain');
          file.writeSync('test');
          expect(file.textSync()).toBe('test');
          expect(file.bytesSync()).toEqual(new Uint8Array([116, 101, 115, 116]));
          expect(file.base64Sync()).toBe('dGVzdA==');
          const file2 = safDirectory.createFile('newFile2', 'text/plain');

          file2.writeSync(new Uint8Array([116, 101, 115, 116]));
          expect(file2.textSync()).toBe('test');
          expect(file2.size).toBe(4);
          expect(safDirectory.size).toBe(8);

          const result = await File.pickFileAsync(safDirectory.uri);
          const safFile = Array.isArray(result) ? result[0] : result;
          expect(safFile.textSync()).toBe('test');
        });

        it('allows picking files from cache directory', async () => {
          const result = await File.pickFileAsync(Paths.cache.uri);
          const safFile = Array.isArray(result) ? result[0] : result;

          expect(safFile.exists).toBe(true);
        });

        it('allows picking directories from cache directory', async () => {
          const dir = await Directory.pickDirectoryAsync(Paths.cache.uri);
          expect(dir.exists).toBe(true);
        });

        it('Supports file handles on SAF files', async () => {
          const safDirectory = await Directory.pickDirectoryAsync();
          safDirectory.list().forEach((sd) => {
            sd.delete();
          });
          const file = safDirectory.createFile('handle.txt', 'text/plain');
          file.writeSync('hello world');

          const reader = file.open(FileMode.ReadOnly);
          expect(reader.size).toBe(11);
          expect(await reader.readBytes(5)).toEqual(new Uint8Array([104, 101, 108, 108, 111])); // hello
          expect(reader.offset).toBe(5);
          expect(reader.readBytesSync(5, { at: 6 })).toEqual(
            new Uint8Array([119, 111, 114, 108, 100])
          ); // world
          expect(reader.offset).toBe(5);
          reader.offset = 6;
          expect(reader.readBytesSync(5)).toEqual(new Uint8Array([119, 111, 114, 108, 100])); // world
          expect(reader.readBytesSync(5)).toEqual(new Uint8Array([]));
          reader.close();

          const appender = file.open(FileMode.Append);
          expect(appender.offset).toBe(11);
          await appender.writeBytes(new Uint8Array([33]));
          appender.writeBytesSync(new Uint8Array([33]));
          expect(appender.offset).toBe(13);
          appender.close();
          expect(file.textSync()).toBe('hello world!!');
          file.delete();
        });
      }

      if (Platform.OS === 'ios') {
        it('allows picking files', async () => {
          const file = new File(testDirectory, 'selectMe.txt');
          file.writeSync('test');
          const result = await File.pickFileAsync(testDirectory);
          const safFile = Array.isArray(result) ? result[0] : result;

          expect(safFile.exists).toBe(true);
          expect(safFile.textSync()).toBe('test');
        });

        it('allows picking directories', async () => {
          const directory = new Directory(testDirectory);
          expect(directory.exists).toBe(true);

          const file = new File(directory, 'test.txt');
          file.writeSync('test');
          expect(file.exists).toBe(true);

          const selectedDirectory = await Directory.pickDirectoryAsync(testDirectory);

          expect(selectedDirectory.exists).toBe(true);
          expect(selectedDirectory.uri).toBe(testDirectory);
          expect(selectedDirectory.list().length).toBe(1);
          expect(selectedDirectory.list()[0].uri).toBe(file.uri);
          expect(selectedDirectory.list()[0] instanceof File).toBe(true);
          expect((selectedDirectory.list()[0] as File).textSync()).toBe('test');

          // Create a file in the selected directory
          const file2 = new File(directory.uri, 'newFile.txt');
          file2.writeSync('test');
          expect(file2.exists).toBe(true);
          expect(file2.textSync()).toBe('test');

          // Delete the file
          file2.delete();
          expect(file2.exists).toBe(false);
        });
      }
    });

    it('Creates a lazy file reference', () => {
      const file = new File('file:///path/to/file');
      expect(file.uri).toBe('file:///path/to/file');
    });

    it('Supports different slash combinations', async () => {
      expect(new File('file:/path/to/file').uri).toBe('file:///path/to/file');

      // This URL is confusing, as path is actually a hostname.
      // We can no longer throw a descriptive error in this case, since this URL scheme is also used for SAF URIs.
      // TODO: Consider bringing back the scheme validation check.
      // expect(() => new File('file://path/to/file').uri).toThrow();

      expect(new File('file://localhost/path/to/file').uri).toBe('file:///path/to/file');
      expect(new File('file:///path/to/file').uri).toBe('file:///path/to/file');
    });

    it('Accepts and correctly handles uris to files', () => {
      expect(new File('file:/path/to/file').uri).toBe('file:///path/to/file');
      expect(new File('file:/path/to/file/').uri).toBe('file:///path/to/file');
    });

    it('Accepts and correctly handles uris to directories', () => {
      expect(new Directory('file:/path/to/file').uri).toBe('file:///path/to/file/');
      expect(new Directory('file:/path/to/file/').uri).toBe('file:///path/to/file/');
    });

    it("Doesn't allow changing the uri property", () => {
      const file = new File('file:///path/to/file');
      expect(() => {
        // @ts-expect-error
        file.uri = 'file:///new/path';
      }).toThrow();
    });

    describe('When a wrong class already exists', () => {
      it("Doesn't allow operations when a file is used with an existing folder path", () => {
        const directory = new Directory(testDirectory, 'test');
        directory.create();
        const file = new File(testDirectory, 'test');
        expect(() => {
          file.textSync();
        }).toThrow();
      });

      it("Doesn't allow operations when a folder is used with an existing file path", () => {
        const file = new File(testDirectory, 'test');
        file.create();
        const directory = new Directory(testDirectory, 'test');
        expect(() => {
          directory.create();
        }).toThrow();
      });

      it('Returns exists false', () => {
        const file = new File(testDirectory, 'test');
        file.create();
        const directory = new Directory(testDirectory, 'test');
        expect(file.exists).toBe(true);
        expect(directory.exists).toBe(false);
      });
    });

    it('Allows reading files from assets', async () => {
      const dir = new Directory(Paths.bundle);

      if (Platform.OS === 'ios') {
        expect(dir.list().map((i) => i.name)).toContain('Info.plist');
        expect(new File(Paths.bundle, 'Info.plist').size > 2000).toBe(true);

        const privacyManifest = new File(Paths.bundle, 'PrivacyInfo.xcprivacy');
        expect(await privacyManifest.text()).toContain('<key>NSPrivacyAccessedAPITypes</key>');
        expect((await privacyManifest.bytes()).length).toBeGreaterThan(100);
      } else {
        expect(dir.list().map((i) => i.name)).toContain('expo-root.pem');
        expect(new File(Paths.bundle, 'expo-root.pem').size > 1000).toBe(true);
      }
    });

    describe('watching files and directories', () => {
      let originalTimeout: number;

      t.beforeAll(() => {
        originalTimeout = t.jasmine.DEFAULT_TIMEOUT_INTERVAL;
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout * 4;
      });

      t.afterAll(() => {
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
      });

      it('returns an idempotent subscription', () => {
        const file = new File(watcherDirectory, 'subscription.txt');
        file.create();

        const subscription = file.watch(() => {});
        subscription.remove();

        expect(() => subscription.remove()).not.toThrow();
      });

      it('emits a modified event when a watched file is written', async () => {
        const file = new File(watcherDirectory, 'modified.txt');
        file.create();
        file.writeSync('before');

        const events: { type: string }[] = [];
        const subscription = file.watch((event) => events.push(event));

        try {
          file.writeSync('after');
          await waitUntil(() => events.some((event) => event.type === 'modified'));

          expect(events.some((event) => event.type === 'modified')).toBe(true);
        } finally {
          subscription.remove();
        }
      });

      it('emits a deleted event when a watched file is deleted', async () => {
        const file = new File(watcherDirectory, 'deleted.txt');
        file.create();

        const events: { type: string }[] = [];
        const subscription = file.watch((event) => events.push(event));

        try {
          file.delete();
          await waitUntil(() => events.some((event) => event.type === 'deleted'));

          expect(events.some((event) => event.type === 'deleted')).toBe(true);
        } finally {
          subscription.remove();
        }
      });

      it('filters events by requested types', async () => {
        const file = new File(watcherDirectory, 'filter.txt');
        file.create();
        file.writeSync('before');

        const events: { type: string }[] = [];
        const subscription = file.watch((event) => events.push(event), {
          events: ['deleted'],
        });

        try {
          file.writeSync('after');
          await delay(300);

          expect(events.length).toBe(0);
        } finally {
          subscription.remove();
        }
      });

      it('emits an event when a child file is created in a watched directory', async () => {
        const directory = new Directory(watcherDirectory, 'children');
        directory.create();

        const events: { type: string; target: File | Directory }[] = [];
        const subscription = directory.watch((event) => events.push(event));

        try {
          const childFile = new File(directory, 'child.txt');
          childFile.create();
          await waitUntil(() => events.length > 0);

          expect(events.length).toBeGreaterThan(0);

          if (Platform.OS === 'ios') {
            expect(events[0]?.type).toBe('modified');
            expect(events[0]?.target instanceof Directory).toBe(true);
            expect(events[0]?.target.uri).toBe(directory.uri);
          } else {
            expect(events.some((event) => event.type === 'created')).toBe(true);
            expect(events.some((event) => event.target instanceof File)).toBe(true);
          }
        } finally {
          subscription.remove();
        }
      });
    });

    if (Platform.OS === 'android') {
      describe('Android bundle directory listing', () => {
        it('returns correct names for files in bundle directory', () => {
          const dir = new Directory(Paths.bundle);
          const items = dir.list();

          // All items should have non-empty names
          for (const item of items) {
            expect(item.name).not.toBe('');
            expect(item.name).not.toBeNull();
            expect(item.name).not.toBeUndefined();
          }
        });

        it('returns non-null sizes for files in bundle directory', () => {
          const dir = new Directory(Paths.bundle);
          const items = dir.list();

          // Find actual files (not directories)
          const files = items.filter((item) => item instanceof File);

          // Files should have non-null sizes
          for (const file of files) {
            expect((file as File).size).not.toBeNull();
            expect((file as File).size).toBeGreaterThan(0);
          }
        });

        it('can list subdirectories without permission errors', () => {
          const dir = new Directory(Paths.bundle);
          const items = dir.list();

          // Find directories
          const directories = items.filter((item) => item instanceof Directory);

          // Should be able to list each subdirectory without throwing
          for (const subdir of directories) {
            expect(() => {
              (subdir as Directory).list();
            }).not.toThrow();
          }
        });

        it('can recursively list nested bundle directories', () => {
          const dir = new Directory(Paths.bundle);

          // Recursive function to test listing
          const testRecursiveList = (directory: Directory, depth: number) => {
            if (depth > 3) return; // Limit depth to avoid infinite loops

            const items = directory.list();
            for (const item of items) {
              // Every item should have a valid name
              expect(item.name).toBeTruthy();

              if (item instanceof Directory) {
                // Subdirectories should be listable
                expect(() => testRecursiveList(item, depth + 1)).not.toThrow();
              } else if (item instanceof File) {
                // Files should have size accessible (may be 0 for empty files, but not null)
                expect(item.size).not.toBeNull();
              }
            }
          };

          expect(() => testRecursiveList(dir, 0)).not.toThrow();
        });

        it('maintains correct asset:// URIs for nested items', () => {
          const dir = new Directory(Paths.bundle);
          const items = dir.list();

          for (const item of items) {
            // All items in bundle should have asset:// URIs
            expect(item.uri.startsWith('asset://')).toBe(true);

            if (item instanceof Directory) {
              const subItems = item.list();
              for (const subItem of subItems) {
                // Nested items should also have asset:// URIs
                expect(subItem.uri.startsWith('asset://')).toBe(true);
              }
            }
          }
        });
      });
    }

    describe('Works with %, # and space characters in names', () => {
      it('Works with spaces as filename', () => {
        const outputFile = new File(testDirectory, 'my new file.txt');
        expect(outputFile.exists).toBe(false);
        outputFile.writeSync('Hello world');
        expect(outputFile.exists).toBe(true);
        expect(outputFile.name).toBe('my new file.txt');
      });

      it('Works with spaces as directory name', () => {
        const dir = new Directory(testDirectory, 'my new folder');
        expect(dir.exists).toBe(false);
        dir.create();
        expect(dir.exists).toBe(true);
        expect(dir.name).toBe('my new folder');
      });

      it('Works with # as directory name', () => {
        const dir = new Directory(testDirectory, 'my#folder');
        expect(dir.exists).toBe(false);
        dir.create();
        expect(dir.exists).toBe(true);
        expect(dir.name).toBe('my#folder');
      });

      it('Ignores # passed in as uri path', () => {
        // note the + sign here – the first argument is first decoded if it is a file url, so the # is stripped
        const dir = new Directory(testDirectory + '/TestFolder#query');
        expect(dir.exists).toBe(false);
        dir.create();
        expect(dir.exists).toBe(true);
        expect(dir.name).toBe('TestFolder');
      });

      it('Works with # as directory name', () => {
        const dir = new Directory(testDirectory, 'my#folder');
        expect(dir.exists).toBe(false);
        dir.create();
        expect(dir.exists).toBe(true);
        expect(dir.name).toBe('my#folder');
      });

      it('Works with % as directory name', () => {
        const dir = new Directory(testDirectory, 'my%folder');
        expect(dir.exists).toBe(false);
        dir.create();
        expect(dir.exists).toBe(true);
        expect(dir.name).toBe('my%folder');
      });

      it('Works with % as file name', () => {
        const dir = new Directory(testDirectory, 'my%file.txt');
        expect(dir.exists).toBe(false);
        dir.create();
        expect(dir.exists).toBe(true);
        expect(dir.name).toBe('my%file.txt');
      });

      it('(disabled) Throws error on invalid uris passed in as argument', () => {
        // We no longer throw on url with hash passed as first argument to constructor, instead clearing the hash segment of the URL during joining paths.
        // expect(() => {
        //   // eslint-disable-next-line no-new
        //   new Directory(testDirectory + '/TestFolder%query');
        // }).toThrow();
      });
    });

    it('Writes a string to a file reference', () => {
      const outputFile = new File(testDirectory, 'file.txt');
      expect(outputFile.exists).toBe(false);
      outputFile.writeSync('Hello world');
      expect(outputFile.exists).toBe(true);
    });

    it('overwrites files by default when using write()', () => {
      const file = new File(testDirectory, 'overwrite-test.txt');
      file.writeSync('First');
      expect(file.textSync()).toBe('First');
      file.writeSync('Second');
      expect(file.textSync()).toBe('Second');
    });

    it('overwrites a longer file with a shorter string', () => {
      const file = new File(testDirectory, 'overwrite-shorter.txt');
      file.writeSync('This is a long string');
      expect(file.textSync()).toBe('This is a long string');
      file.writeSync('Short');
      expect(file.textSync()).toBe('Short');
    });

    it('Writes a base64 encoded string to a file reference using File.writeSync', () => {
      const outputFile = new File(testDirectory, 'file.txt');
      expect(outputFile.exists).toBe(false);
      outputFile.writeSync('SGVsbG8gd29ybGQh', { encoding: 'base64' });
      expect(outputFile.textSync()).toEqual('Hello world!');
    });

    it('Writes a base64 encoded string to a file reference using File.write', async () => {
      const outputFile = new File(testDirectory, 'file_async.txt');
      expect(outputFile.exists).toBe(false);
      await outputFile.write('SGVsbG8gd29ybGQh', { encoding: 'base64' });
      expect(outputFile.textSync()).toEqual('Hello world!');
    });

    it('Writes a string to a file reference using File.writeSync', async () => {
      const outputFile = new File(testDirectory, 'file.txt');
      outputFile.create();
      outputFile.writeSync(new Uint8Array([97, 98, 99]));
      expect(outputFile.exists).toBe(true);
      expect(await outputFile.bytes()).toEqual(new Uint8Array([97, 98, 99]));
      expect(outputFile.bytesSync()).toEqual(new Uint8Array([97, 98, 99]));
      expect(await outputFile.text()).toBe('abc');
      expect(outputFile.textSync()).toBe('abc');
    });

    it('Writes a string to a file reference using File.write', async () => {
      const outputFile = new File(testDirectory, 'file_async.txt');
      outputFile.create();
      await outputFile.write('0abcd');
      expect(outputFile.exists).toBe(true);
      expect(await outputFile.text()).toBe('0abcd');
    });

    it('Reads a string from a file reference', async () => {
      const outputFile = new File(testDirectory, 'file2.txt');
      outputFile.writeSync('Hello world');
      expect(outputFile.exists).toBe(true);
      const content = await outputFile.text();
      expect(content).toBe('Hello world');
      const contentSync = outputFile.textSync();
      expect(contentSync).toBe('Hello world');
    });

    describe('Append option', () => {
      it('appends a string using legacy writeAsStringAsync', async () => {
        const fileUri = testDirectory + 'legacy-append.txt';
        await FS.writeAsStringAsync(fileUri, 'Hello');
        await FS.writeAsStringAsync(fileUri, ' world', { append: true });
        const content = await FS.readAsStringAsync(fileUri);
        expect(content).toBe('Hello world');
      });

      it('overwrites files by default when using writeAsStringAsync', async () => {
        const fileUri = testDirectory + 'overwrite-legacy.txt';
        await FS.writeAsStringAsync(fileUri, 'First');
        expect(await FS.readAsStringAsync(fileUri)).toBe('First');
        await FS.writeAsStringAsync(fileUri, 'Second');
        expect(await FS.readAsStringAsync(fileUri)).toBe('Second');
      });

      it('appends a base64 string using legacy writeAsStringAsync', async () => {
        const fileUri = testDirectory + 'legacy-append-base64.txt';
        await FS.writeAsStringAsync(fileUri, 'Hello');
        // ' world' in base64 is 'IHdvcmxk'
        await FS.writeAsStringAsync(fileUri, 'IHdvcmxk', {
          encoding: 'base64',
          append: true,
        });
        const content = await FS.readAsStringAsync(fileUri);
        expect(content).toBe('Hello world');
      });

      it('appends a string using File.writeSync', async () => {
        const file = new File(testDirectory, 'next-append.txt');
        file.writeSync('Hello');
        file.writeSync(' world', { append: true });
        expect(file.textSync()).toBe('Hello world');
      });

      it('appends a string using File.write', async () => {
        const file = new File(testDirectory, 'next-append_async.txt');
        await file.write('Hello');
        await file.write(' world', { append: true });
        expect(file.textSync()).toBe('Hello world');
      });

      it('appends bytes using File.writeSync', async () => {
        const file = new File(testDirectory, 'next-append-bytes.txt');
        file.writeSync('Hello');
        file.writeSync(new Uint8Array([32, 119, 111, 114, 108, 100]), { append: true }); // ' world'
        expect(file.textSync()).toBe('Hello world');
      });

      it('appends bytes using File.write', async () => {
        const file = new File(testDirectory, 'next-append-bytes_async.txt');
        await file.write('Hello');
        await file.write(new Uint8Array([32, 119, 111, 114, 108, 100]), { append: true }); // ' world'
        expect(file.textSync()).toBe('Hello world');
      });

      it('creates a new file if append is true but file does not exist', async () => {
        const file = new File(testDirectory, 'new-file-append.txt');
        file.writeSync('Hello', { append: true });
        expect(file.textSync()).toBe('Hello');
      });
    });

    it('Deletes a file reference', () => {
      const outputFile = new File(testDirectory, 'file3.txt');
      outputFile.writeSync('Hello world');
      expect(outputFile.exists).toBe(true);

      outputFile.delete();
      expect(outputFile.exists).toBe(false);
    });

    // write 2 tests that tests recursive directory deletion both for regular and for a saf directory
    it('recursively deletes a regular directory', () => {
      const parentDir = new Directory(testDirectory, 'parent');
      parentDir.create();
      const childDir = new Directory(parentDir, 'child');
      childDir.create();
      const file = new File(childDir, 'file.txt');
      file.writeSync('Hello world');
      expect(parentDir.exists).toBe(true);
      parentDir.delete();
      expect(parentDir.exists).toBe(false);
      expect(childDir.exists).toBe(false);
      expect(file.exists).toBe(false);
    });

    it('recursively deletes a SAF directory (Android only)', async () => {
      if (Platform.OS === 'android' && !shouldSkipTestsRequiringPermissions) {
        const safDir = (await Directory.pickDirectoryAsync()).createDirectory('test_case_deletion');
        const childFile = safDir.createDirectory('child').createFile('childFile', 'text/plain');
        expect(safDir.exists).toBe(true);
        expect(childFile.exists).toBe(true);

        safDir.delete();
        expect(safDir.exists).toBe(false);
        expect(childFile.exists).toBe(false);
      }
    });

    it('Throws if a file does not exist', () => {
      const file = new File('file:///path/to/file');
      expect(() => file.delete()).toThrow();
    });

    it('Creates a folder', () => {
      const folder = new Directory(testDirectory, 'newFolder');
      folder.create();
      expect(folder.exists).toBe(true);
    });

    it('Creates a folder without a slash', () => {
      const folder = new Directory(testDirectory, 'newFolder2');
      folder.create();
      expect(folder.exists).toBe(true);
    });

    it('Creates a folder with subdirectories if intermediates is set', () => {
      const folder = new Directory(testDirectory, 'some', 'subdirectory', 'here');
      folder.create({ intermediates: true });
      expect(folder.exists).toBe(true);
    });

    it('Throws en error while creating a folder with subdirectories if intermediates is not set', () => {
      const folder = new Directory(testDirectory, 'some', 'subdirectory', 'here');
      expect(() => folder.create()).toThrow();
      expect(() => folder.create({ intermediates: false })).toThrow();
      expect(folder.exists).toBe(false);
    });

    it('throws an error if the directory already exists and idempotent is false', () => {
      const directory = new Directory(testDirectory, 'test');
      directory.create();
      let error;
      try {
        directory.create({ idempotent: false });
      } catch (e) {
        error = e;
      }
      expect(error).toBeDefined();
    });

    it('does not throw an error if the directory already exists and idempotent is true', () => {
      const directory = new Directory(testDirectory, 'test');
      directory.create();
      let error;
      try {
        directory.create({ idempotent: true });
      } catch (e) {
        error = e;
      }
      expect(error).not.toBeDefined();
    });

    it('Creates an empty file', () => {
      const file = new File(testDirectory, 'newFolder');
      file.create();
      expect(file.exists).toBe(true);
      expect(file.textSync()).toBe('');
    });

    it('Throws an error if the file exists', () => {
      const file = new File(testDirectory, 'newFolder');
      file.create();
      expect(file.exists).toBe(true);
      expect(file.textSync()).toBe('');
    });

    it('Overwrites a file if it exists and `overwrite` is set', () => {
      const file = new File(testDirectory, 'newFolder');
      file.create();
      expect(file.exists).toBe(true);
      file.writeSync('Hello world');
      expect(file.textSync()).toBe('Hello world');
      file.create({ overwrite: true });
      expect(file.textSync()).toBe('');
    });

    it('Deletes a folder', () => {
      const folder = new Directory(testDirectory, 'newFolder');
      folder.create();
      expect(folder.exists).toBe(true);

      folder.delete();
      expect(folder.exists).toBe(false);
    });

    it('Deletes a folder containing another folder', () => {
      const folder = new Directory(testDirectory, 'newFolder2');
      folder.create();

      const child = new Directory(folder, 'child');
      child.create();

      expect(folder.exists).toBe(true);

      folder.delete();
      expect(folder.exists).toBe(false);
    });

    describe('When copying a file', () => {
      it("Throws an error when it doesn't exist", () => {
        const src = new File(testDirectory, 'file.txt');
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        expect(() => src.copySync(dstFolder)).toThrow();
      });

      it('Copies it to a folder', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('Hello world');
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        src.copySync(dstFolder);
        expect(src.exists).toBe(true);
        expect(src.textSync()).toBe('Hello world');
        const dst = new File(testDirectory, '/destination/file.txt');
        expect(dst.exists).toBe(true);
        expect(dst.textSync()).toBe('Hello world');
      });

      it('Throws an error when copying to a nonexistant folder without options', () => {
        const file = new File(testDirectory, 'file.txt');
        file.writeSync('Hello world');
        const folder = new Directory(testDirectory, 'destination');
        expect(() => file.copySync(folder)).toThrow();
      });

      it('Copies it to a file', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('Hello world');
        const dst = new File(testDirectory, 'file2.txt');
        src.copySync(dst);
        expect(dst.exists).toBe(true);
        expect(dst.textSync()).toBe('Hello world');
        expect(src.exists).toBe(true);
      });

      it('Can copy from cache to documents', async () => {
        const src = new File(Paths.cache, 'file.txt');
        const dst = new File(Paths.document, 'file.txt');
        // cleanup
        try {
          src.delete();
        } catch {}
        try {
          dst.delete();
        } catch {}
        src.writeSync('Hello world');
        src.copySync(dst);
        expect(dst.uri).toBe(FS.documentDirectory + 'file.txt');
        expect(dst.exists).toBe(true);
        expect(await dst.digest('MD5')).toBe(await src.digest('MD5'));
      });

      it('throws when destination file exists and overwrite is not set', () => {
        const src = new File(testDirectory, 'src.txt');
        src.writeSync('source');
        const dst = new File(testDirectory, 'dst.txt');
        dst.writeSync('destination');
        expect(() => src.copySync(dst)).toThrow();
      });

      it('overwrites destination file when overwrite is true', () => {
        const src = new File(testDirectory, 'src.txt');
        src.writeSync('source');
        const dst = new File(testDirectory, 'dst.txt');
        dst.writeSync('destination');
        src.copySync(dst, { overwrite: true });
        expect(dst.textSync()).toBe('source');
        expect(src.exists).toBe(true);
      });

      it('overwrites file in destination directory when overwrite is true', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('new content');
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        const existing = new File(dstFolder, 'file.txt');
        existing.writeSync('old content');
        src.copySync(dstFolder, { overwrite: true });
        expect(new File(dstFolder, 'file.txt').textSync()).toBe('new content');
      });
    });

    describe('When copying a directory', () => {
      it('copies it to a folder', () => {
        const src = new Directory(testDirectory, 'directory');
        src.create();
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        src.copySync(dstFolder);
        expect(src.exists).toBe(true);
        expect(new Directory(testDirectory, 'destination/directory').exists).toBe(true);
      });

      it('Throws an error when copying to a nonexistant folder without options', () => {
        const file = new Directory(testDirectory, 'directory/');
        file.create();
        const folder = new Directory(testDirectory, 'some/nonexistent/directory/');
        expect(() => file.copySync(folder)).toThrow();
      });

      it('Creates a copy of the directory if only the bottom level destination directory does not exist', () => {
        const file = new Directory(testDirectory, 'source/');
        file.create();
        const destination = new Directory(testDirectory, 'newDestination/');
        file.copySync(destination);
        expect(destination.uri).toBe(testDirectory + 'newDestination/');
        expect(file.uri).toBe(testDirectory + 'source/');
      });

      // this should not be allowed by TS, but we can handle it anyways
      it('throws an error when copying it to a file', () => {
        const src = new Directory(testDirectory, 'directory/');
        src.create();
        const dst = new File(testDirectory, 'file2.txt');
        dst.create();
        expect(() => src.copySync(dst)).toThrow();
      });

      it('overwrites destination directory when overwrite is true', () => {
        const src = new Directory(testDirectory, 'srcDir');
        src.create();
        new File(src, 'file.txt').writeSync('from source');

        const dst = new Directory(testDirectory, 'dstDir');
        dst.create();
        new File(dst, 'old.txt').writeSync('old content');

        src.copySync(dst, { overwrite: true });
        expect(dst.exists).toBe(true);
      });
    });

    describe('When moving a file', () => {
      it("Throws an error when it doesn't exist", () => {
        const src = new File(testDirectory, 'file.txt');
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        expect(() => src.moveSync(dstFolder)).toThrow();
      });

      it('moves it to a folder', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('Hello world');
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        src.moveSync(dstFolder);
        expect(src.exists).toBe(true);
        const dst = new File(testDirectory, '/destination/file.txt');
        expect(src.uri).toBe(dst.uri);
        expect(dst.exists).toBe(true);
        expect(dst.textSync()).toBe('Hello world');
      });

      it('Throws an error when moving to a nonexistant folder without options', () => {
        const file = new File(testDirectory, 'file.txt');
        file.writeSync('Hello world');
        const folder = new Directory(testDirectory, 'destination');
        expect(() => file.moveSync(folder)).toThrow();
      });

      it('moves it to a file', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('Hello world');
        const dst = new File(testDirectory, 'file2.txt');
        src.moveSync(dst);
        expect(dst.exists).toBe(true);
        expect(dst.textSync()).toBe('Hello world');
        expect(src.exists).toBe(true);
        expect(src.uri).toBe(dst.uri);
      });

      it('throws when destination file exists and overwrite is not set', () => {
        const src = new File(testDirectory, 'src.txt');
        src.writeSync('source');
        const dst = new File(testDirectory, 'dst.txt');
        dst.writeSync('destination');
        expect(() => src.moveSync(dst)).toThrow();
      });

      it('overwrites destination file when overwrite is true', () => {
        const src = new File(testDirectory, 'src.txt');
        src.writeSync('source');
        const dst = new File(testDirectory, 'dst.txt');
        dst.writeSync('destination');
        src.moveSync(dst, { overwrite: true });
        expect(dst.textSync()).toBe('source');
        expect(src.uri).toBe(dst.uri);
      });

      it('overwrites file in destination directory when overwrite is true', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('new content');
        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        new File(dstFolder, 'file.txt').writeSync('old content');
        src.moveSync(dstFolder, { overwrite: true });
        expect(new File(dstFolder, 'file.txt').textSync()).toBe('new content');
        expect(src.uri).toBe(new File(dstFolder, 'file.txt').uri);
      });
    });

    describe('When renaming a file', () => {
      it('renames a file and updates its uri and existence', () => {
        const originalFile = new File(testDirectory, 'original.txt');
        originalFile.writeSync('Hello world');
        originalFile.rename('renamed.txt');
        expect(originalFile.exists).toBe(true);
        expect(originalFile.uri).toBe(testDirectory + 'renamed.txt');
      });

      it('renames a file and verifies it appears in the parent directory listing', () => {
        const fileToRename = new File(testDirectory, 'toRename.txt');
        fileToRename.writeSync('Hello world');
        fileToRename.rename('renamedFile.txt');

        const parentDir = new Directory(testDirectory);
        const files = parentDir.list();
        expect(files.length).toBe(1);
        expect(files[0].uri).toBe(testDirectory + 'renamedFile.txt');
      });

      it('ensures the old file name no longer exists after renaming', () => {
        const file = new File(testDirectory, 'oldName.txt');
        file.writeSync('Hello world');
        file.rename('newName.txt');
        expect(new File(testDirectory, 'oldName.txt').exists).toBe(false);
        expect(new File(testDirectory, 'newName.txt').exists).toBe(true);
      });

      it('retains file contents after renaming', () => {
        const file = new File(testDirectory, 'contentFile.txt');
        file.writeSync('Sample content');
        file.rename('contentFileRenamed.txt');
        const renamedFile = new File(testDirectory, 'contentFileRenamed.txt');
        expect(renamedFile.textSync()).toBe('Sample content');
      });

      it('throws an error when renaming to an existing file name', () => {
        const file1 = new File(testDirectory, 'fileA.txt');
        const file2 = new File(testDirectory, 'fileB.txt');
        file1.writeSync('A');
        file2.writeSync('B');
        expect(() => file1.rename('fileB.txt')).toThrow();
      });

      it('throws an error when renaming a non-existent file', () => {
        const file = new File(testDirectory, 'doesNotExist.txt');
        expect(() => file.rename('shouldNotWork.txt')).toThrow();
      });

      it('renames a file and preserves file metadata', async () => {
        const file = new File(testDirectory, 'metadata.txt');
        file.writeSync('Content');
        const originalSize = file.size;
        const originalMd5 = await file.digest('MD5');
        file.rename('metadataRenamed.txt');
        expect(file.size).toBe(originalSize);
        expect(await file.digest('MD5')).toBe(originalMd5);
      });

      it('throws an error when renaming to an empty string', () => {
        const file = new File(testDirectory, 'file.txt');
        file.writeSync('Content');
        expect(() => file.rename('')).toThrow();
      });

      it('renames a file and updates parent directory listing correctly', () => {
        const file1 = new File(testDirectory, 'file1.txt');
        const file2 = new File(testDirectory, 'file2.txt');
        file1.writeSync('Content 1');
        file2.writeSync('Content 2');

        file1.rename('renamedFile1.txt');

        const parentDir = new Directory(testDirectory);
        const files = parentDir.list();
        const fileNames = files.map((f) => f.name).sort();
        expect(fileNames).toEqual(['file2.txt', 'renamedFile1.txt']);
      });
    });

    describe('When moving a directory', () => {
      it('moves it to a folder', () => {
        const src = new Directory(testDirectory, 'directory/');
        src.create();
        const dstFolder = new Directory(testDirectory, 'destination/');
        dstFolder.create();
        src.moveSync(dstFolder);
        expect(src.exists).toBe(true);
        const dst = new Directory(testDirectory, 'destination/directory/');
        expect(src.uri).toBe(dst.uri);
        expect(dst.exists).toBe(true);
      });

      it('Throws an error when moving to a nonexistant folder without options', () => {
        const file = new File(testDirectory, 'file.txt');
        file.writeSync('Hello world');
        const folder = new Directory(testDirectory, 'some/nonexistent/directory/');
        expect(() => file.moveSync(folder)).toThrow();
      });

      it('Renames the directory if only the bottom level destination directory does not exist', () => {
        const file = new Directory(testDirectory, 'source/');
        file.create();
        const folder = new Directory(testDirectory, 'newDestination/');
        file.moveSync(folder);
        expect(file.uri).toBe(testDirectory + 'newDestination/');
      });

      // this should not be allowed by TS, but we can handle it anyways
      it('throws an error when moving it to a file', () => {
        const src = new Directory(testDirectory, 'directory/');
        src.create();
        const dst = new File(testDirectory, 'file2.txt');
        dst.create();
        expect(() => src.moveSync(dst)).toThrow();
      });

      it('overwrites destination directory when overwrite is true', () => {
        const src = new Directory(testDirectory, 'srcDir');
        src.create();
        new File(src, 'file.txt').writeSync('from source');

        const dstFolder = new Directory(testDirectory, 'destination');
        dstFolder.create();
        const dst = new Directory(dstFolder, 'srcDir');
        dst.create();
        new File(dst, 'old.txt').writeSync('old content');

        src.moveSync(dstFolder, { overwrite: true });
        expect(src.exists).toBe(true);
        expect(src.uri).toBe(dst.uri);
        expect(new File(dst, 'file.txt').textSync()).toBe('from source');
      });
    });

    // With `overwrite`, copy and move delete the existing target before they write it.
    // When that target is the source, or a directory that contains the source,
    // the delete would destroy the data the caller asked to copy or move.
    describe('When the copy or move target is the source or contains it', () => {
      it('refuses to copy a file into its own directory with overwrite', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('keep me');
        expect(() => src.copySync(new Directory(testDirectory), { overwrite: true })).toThrow();
        expect(src.textSync()).toBe('keep me');
      });

      it('refuses to move a file into its own directory with overwrite', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('keep me');
        expect(() => src.moveSync(new Directory(testDirectory), { overwrite: true })).toThrow();
        expect(src.textSync()).toBe('keep me');
      });

      it('refuses to copy a file onto itself with overwrite', () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('keep me');
        expect(() =>
          src.copySync(new File(testDirectory, 'file.txt'), { overwrite: true })
        ).toThrow();
        expect(src.textSync()).toBe('keep me');
      });

      it('refuses to copy a directory into its own parent with overwrite', () => {
        const src = new Directory(testDirectory, 'srcDir');
        src.create();
        new File(src, 'file.txt').writeSync('keep me');
        expect(() => src.copySync(new Directory(testDirectory), { overwrite: true })).toThrow();
        expect(new File(src, 'file.txt').textSync()).toBe('keep me');
      });

      it('refuses to move a directory into its own parent with overwrite', () => {
        const src = new Directory(testDirectory, 'srcDir');
        src.create();
        new File(src, 'file.txt').writeSync('keep me');
        expect(() => src.moveSync(new Directory(testDirectory), { overwrite: true })).toThrow();
        expect(new File(src, 'file.txt').textSync()).toBe('keep me');
      });

      it('refuses to move a directory onto a directory that contains it', () => {
        // `same/same` moved into the test directory resolves to `same`, the parent of the source.
        const outer = new Directory(testDirectory, 'same');
        outer.create();
        const src = new Directory(outer, 'same');
        src.create();
        new File(src, 'file.txt').writeSync('keep me');
        expect(() => src.moveSync(new Directory(testDirectory), { overwrite: true })).toThrow();
        expect(new File(src, 'file.txt').textSync()).toBe('keep me');
      });

      it('refuses to copy a file onto a directory that contains it', () => {
        // `same/same` copied into the test directory resolves to `same`, the parent of the source.
        const outer = new Directory(testDirectory, 'same');
        outer.create();
        const src = new File(outer, 'same');
        src.writeSync('keep me');
        expect(() => src.copySync(new Directory(testDirectory), { overwrite: true })).toThrow();
        expect(src.textSync()).toBe('keep me');
      });

      it('refuses to copy a file onto its own directory passed as a file', () => {
        const parent = new Directory(testDirectory, 'parent');
        parent.create();
        const src = new File(parent, 'file.txt');
        src.writeSync('keep me');
        expect(() =>
          src.copySync(new File(testDirectory, 'parent'), { overwrite: true })
        ).toThrow();
        expect(src.textSync()).toBe('keep me');
      });

      it('still moves a file into an ancestor of its directory with overwrite', () => {
        const parent = new Directory(testDirectory, 'parent');
        parent.create();
        const src = new File(parent, 'file.txt');
        src.writeSync('moved');
        src.moveSync(new Directory(testDirectory), { overwrite: true });
        expect(src.uri).toBe(testDirectory + 'file.txt');
        expect(src.textSync()).toBe('moved');
        expect(parent.exists).toBe(true);
      });

      if (Platform.OS === 'android' && testDirectory.startsWith('file:///data/user/0/')) {
        it('refuses to copy a file onto itself through a path alias with overwrite', () => {
          const src = new File(testDirectory, 'file.txt');
          src.writeSync('keep me');
          // `/data/data` and `/data/user/0` are two paths to the same app data directory.
          const aliasDirectory = new Directory(
            testDirectory.replace('file:///data/user/0/', 'file:///data/data/')
          );
          expect(new File(aliasDirectory, 'file.txt').textSync()).toBe('keep me');
          expect(() => src.copySync(aliasDirectory, { overwrite: true })).toThrow();
          expect(src.textSync()).toBe('keep me');
        });
      }
    });

    if (Platform.OS === 'android') {
      describeWithPermissions('Cross-backend copy/move operations (Android SAF)', () => {
        let originalTimeout: number;
        let safDirectory: Directory;
        let localDirectory: Directory;

        t.beforeAll(async () => {
          originalTimeout = t.jasmine.DEFAULT_TIMEOUT_INTERVAL;
          t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout * 10;

          // User will pick a SAF directory before tests run
          safDirectory = await Directory.pickDirectoryAsync();
        });

        t.afterAll(() => {
          t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
        });

        t.beforeEach(async () => {
          // Clean up SAF directory
          safDirectory.list().forEach((item) => {
            try {
              item.delete();
            } catch {}
          });

          // Create local test directory
          localDirectory = new Directory(testDirectory, 'saf-tests');
          localDirectory.create({ intermediates: true });
        });

        t.afterEach(() => {
          // Clean up local directory
          try {
            localDirectory.delete();
          } catch {}

          // Clean up SAF directory
          safDirectory.list().forEach((item) => {
            try {
              item.delete();
            } catch {}
          });
        });

        describe('Copy operations - SAF file', () => {
          it('copies SAF file -> SAF directory (creates file inside)', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test content');

            const dstDir = safDirectory.createDirectory('targetDir');
            srcFile.copySync(dstDir);

            // Look for the file inside the destination directory
            const copiedFile = dstDir.list().find((item) => item.name === 'source.txt') as File;
            expect(copiedFile).toBeDefined();
            expect(copiedFile.textSync()).toBe('test content');
            expect(srcFile.textSync()).toBe('test content'); // Source still exists
          });

          it('copies SAF file -> local file', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test content');

            const dstFile = new File(localDirectory, 'dest.txt');
            srcFile.copySync(dstFile);

            expect(srcFile.exists).toBe(true);
            expect(dstFile.exists).toBe(true);
            expect(dstFile.textSync()).toBe('test content');
          });

          it('copies SAF file -> local directory (creates file inside)', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test content');

            srcFile.copySync(localDirectory);

            const copiedFile = new File(localDirectory, 'source.txt');
            expect(copiedFile.exists).toBe(true);
            expect(copiedFile.textSync()).toBe('test content');
          });
        });

        describe('Copy operations - SAF directory', () => {
          it('copies SAF directory -> SAF directory (existing)', () => {
            const srcDir = safDirectory.createDirectory('sourceDir');
            const srcFile = srcDir.createFile('nested.txt', 'text/plain');
            srcFile.writeSync('nested content');

            const dstDir = safDirectory.createDirectory('destDir');
            srcDir.copySync(dstDir);

            // Find the copied directory inside destDir
            const copiedDir = dstDir.list().find((item) => item.name === 'sourceDir') as Directory;
            expect(copiedDir).toBeDefined();
            expect(copiedDir.list().length).toBe(1);

            const copiedFile = copiedDir.list()[0] as File;
            expect(copiedFile.textSync()).toBe('nested content');
          });

          it('copies SAF directory -> local directory (existing)', () => {
            const srcDir = safDirectory.createDirectory('sourceDir2');
            const srcFile = srcDir.createFile('nested.txt', 'text/plain');
            srcFile.writeSync('nested content');

            // Destination directory must exist for directory copy
            srcDir.copySync(localDirectory);

            const copiedDir = new Directory(localDirectory, 'sourceDir2');
            expect(copiedDir.exists).toBe(true);
            expect(copiedDir.list().length).toBe(1);

            const copiedFile = new File(copiedDir, 'nested.txt');
            expect(copiedFile.textSync()).toBe('nested content');
          });
        });

        describe('Copy operations - local to SAF', () => {
          it('copies local file -> SAF directory (creates file inside)', () => {
            const srcFile = new File(localDirectory, 'localfile.txt');
            srcFile.writeSync('test content');

            const dstDir = safDirectory.createDirectory('localToSafDir');
            srcFile.copySync(dstDir);

            const copiedFile = dstDir.list().find((item) => item.name === 'localfile.txt') as File;
            expect(copiedFile).toBeDefined();
            expect(copiedFile.textSync()).toBe('test content');
            expect(srcFile.exists).toBe(true); // Source still exists
          });

          it('copies local directory -> SAF directory (existing)', () => {
            const srcDir = new Directory(localDirectory, 'localSourceDir');
            srcDir.create();
            const srcFile = new File(srcDir, 'nested.txt');
            srcFile.writeSync('nested content');

            srcDir.copySync(safDirectory);

            const copiedDir = safDirectory
              .list()
              .find((item) => item.name === 'localSourceDir') as Directory;
            expect(copiedDir).toBeDefined();
            expect(copiedDir.list().length).toBe(1);

            const copiedFile = copiedDir.list()[0] as File;
            expect(copiedFile.textSync()).toBe('nested content');
          });
        });

        describe('Copy operations - asset files', () => {
          it('copies asset file -> local file', () => {
            const assetFile = new File(Paths.bundle, 'expo-root.pem');
            const dstFile = new File(localDirectory, 'asset-copy.txt');

            assetFile.copySync(dstFile);

            expect(dstFile.exists).toBe(true);
            expect(dstFile.size).toBe(assetFile.size);
          });

          it('copies asset file -> local directory (creates file inside)', () => {
            const assetFile = new File(Paths.bundle, 'expo-root.pem');
            const localDir2 = new Directory(localDirectory, 'assetCopyDest');
            localDir2.create();

            assetFile.copySync(localDir2);

            const copiedFile = new File(localDir2, 'expo-root.pem');
            expect(copiedFile.exists).toBe(true);
            expect(copiedFile.size).toBe(assetFile.size);
          });

          it('copies asset file -> SAF directory (creates file inside)', () => {
            const assetFile = new File(Paths.bundle, 'expo-root.pem');
            const dstDir = safDirectory.createDirectory('assetsSaf');

            assetFile.copySync(dstDir);

            const copiedFile = dstDir.list().find((item) => item.name === 'expo-root.pem') as File;
            expect(copiedFile).toBeDefined();
            expect(copiedFile.size).toBe(assetFile.size);
          });
        });

        describe('Move operations - SAF file', () => {
          it('moves SAF file -> SAF directory (creates file inside)', () => {
            const srcFile = safDirectory.createFile('moveSource.txt', 'text/plain');
            srcFile.writeSync('test content');
            const originalUri = srcFile.uri;

            const dstDir = safDirectory.createDirectory('moveTargetDir');
            srcFile.moveSync(dstDir);

            expect(srcFile.exists).toBe(true);
            expect(srcFile.textSync()).toBe('test content');
            expect(new File(originalUri).exists).toBe(false);

            const movedFile = dstDir.list().find((item) => item.name === 'moveSource.txt') as File;
            expect(movedFile).toBeDefined();
            expect(movedFile.textSync()).toBe('test content');
            expect(movedFile.uri).toBe(srcFile.uri); // URI updated
          });

          it('moves SAF file -> local file', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test content');
            const originalUri = srcFile.uri;

            const dstFile = new File(localDirectory, 'dest.txt');
            srcFile.moveSync(dstFile);

            expect(srcFile.uri).toBe(dstFile.uri);
            expect(dstFile.exists).toBe(true);
            expect(dstFile.textSync()).toBe('test content');
            expect(new File(originalUri).exists).toBe(false);
          });

          it('moves SAF file -> local directory (creates file inside)', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test content');
            const originalUri = srcFile.uri;

            srcFile.moveSync(localDirectory);

            const movedFile = new File(localDirectory, 'source.txt');
            expect(movedFile.exists).toBe(true);
            expect(movedFile.textSync()).toBe('test content');
            expect(srcFile.uri).toBe(movedFile.uri);
            expect(new File(originalUri).exists).toBe(false);
          });
        });

        describe('Move operations - SAF directory', () => {
          it('moves SAF directory -> SAF directory (existing)', () => {
            const srcDir = safDirectory.createDirectory('moveSrcDir');
            const srcFile = srcDir.createFile('nested.txt', 'text/plain');
            srcFile.writeSync('nested content');
            const originalUri = srcDir.uri;

            const dstDir = safDirectory.createDirectory('moveDestDir');
            srcDir.moveSync(dstDir);

            expect(srcDir.exists).toBe(true);
            expect(new Directory(originalUri).exists).toBe(false);

            const movedFile = srcDir.list()[0] as File;
            expect(movedFile.textSync()).toBe('nested content');
          });

          it('moves SAF directory -> local directory (existing)', () => {
            const srcDir = safDirectory.createDirectory('moveSrcDir2');
            const srcFile = srcDir.createFile('nested.txt', 'text/plain');
            srcFile.writeSync('nested content');
            const originalUri = srcDir.uri;

            const localDest = new Directory(localDirectory, 'safMoveTarget');
            localDest.create();

            srcDir.moveSync(localDest);

            expect(srcDir.exists).toBe(true);
            expect(new Directory(originalUri).exists).toBe(false);

            const movedFile = new File(srcDir, 'nested.txt');
            expect(movedFile.textSync()).toBe('nested content');
          });
        });

        describe('Move operations - local to SAF', () => {
          it('moves local file -> SAF directory (creates file inside)', () => {
            const srcFile = new File(localDirectory, 'localMoveFile.txt');
            srcFile.writeSync('test content');
            const originalUri = srcFile.uri;

            const dstDir = safDirectory.createDirectory('localMoveTarget');
            srcFile.moveSync(dstDir);

            expect(srcFile.exists).toBe(true);
            expect(srcFile.textSync()).toBe('test content');
            expect(new File(originalUri).exists).toBe(false);

            const movedFile = dstDir
              .list()
              .find((item) => item.name === 'localMoveFile.txt') as File;
            expect(movedFile).toBeDefined();
            expect(movedFile.textSync()).toBe('test content');
            expect(movedFile.uri).toBe(srcFile.uri); // URI updated
          });

          it('moves local directory -> SAF directory (existing)', () => {
            const srcDir = new Directory(localDirectory, 'localMoveDir');
            srcDir.create();
            const srcFile = new File(srcDir, 'nested.txt');
            srcFile.writeSync('nested content');
            const originalUri = srcDir.uri;

            srcDir.moveSync(safDirectory);

            expect(srcDir.exists).toBe(true);
            expect(new Directory(originalUri).exists).toBe(false);

            const movedDir = new Directory(srcDir.uri);
            const movedFile = movedDir.list().find((item) => item.name === 'nested.txt') as File;
            expect(movedFile.textSync()).toBe('nested content');
          });
        });

        describe('Error handling', () => {
          it('throws when moving asset file (read-only)', () => {
            const assetFile = new File(Paths.bundle, 'expo-root.pem');
            const dstFile = new File(localDirectory, 'dest.txt');

            expect(() => assetFile.moveSync(dstFile)).toThrow();
          });

          it('throws when copying directory to file', () => {
            const srcDir = safDirectory.createDirectory('sourceDir');
            const dstFile = new File(localDirectory, 'file.txt');
            dstFile.create();

            expect(() => srcDir.copySync(dstFile)).toThrow();
          });

          it('throws when moving directory to file', () => {
            const srcDir = safDirectory.createDirectory('sourceDir');
            const dstFile = new File(localDirectory, 'file.txt');
            dstFile.create();

            expect(() => srcDir.moveSync(dstFile)).toThrow();
          });

          it('throws when destination directory does not exist (file copy)', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test');
            const nonExistentDir = new Directory(localDirectory, 'nonexistent');

            expect(() => srcFile.copySync(nonExistentDir)).toThrow();
          });

          it('throws when destination directory does not exist (file move)', () => {
            const srcFile = safDirectory.createFile('source.txt', 'text/plain');
            srcFile.writeSync('test');
            const nonExistentDir = new Directory(localDirectory, 'nonexistent');

            expect(() => srcFile.moveSync(nonExistentDir)).toThrow();
          });
        });
      });
    }

    describe('When renaming a directory', () => {
      it('renames a directory and updates its uri and parent listing', () => {
        const originalDir = new Directory(testDirectory, 'oldName/');
        originalDir.create();
        originalDir.rename('renamedDir');
        expect(originalDir.exists).toBe(true);
        expect(originalDir.uri).toBe(testDirectory + 'renamedDir/');

        const parentDir = new Directory(testDirectory);
        const contents = parentDir.list();
        expect(contents.length).toBe(1);
        expect(contents[0].uri).toBe(testDirectory + 'renamedDir/');
      });

      it('preserves directory contents after renaming', () => {
        const dir = new Directory(testDirectory, 'contentDir/');
        dir.create();
        const file = new File(dir, 'file.txt');
        file.writeSync('test');
        dir.rename('renamedContentDir');
        const renamedDir = new Directory(testDirectory, 'renamedContentDir/');
        expect(renamedDir.exists).toBe(true);
        const files = renamedDir.list();
        expect(files.length).toBe(1);
        expect(files[0].name).toBe('file.txt');
        expect(new File(renamedDir, 'file.txt').textSync()).toBe('test');
      });

      it('throws an error when renaming a directory to an existing directory name', () => {
        const dir1 = new Directory(testDirectory, 'dir1/');
        const dir2 = new Directory(testDirectory, 'dir2/');
        dir1.create();
        dir2.create();
        expect(() => dir1.rename('dir2')).toThrow();
      });

      it('throws an error when renaming a non-existent directory', () => {
        const nonExistentDir = new Directory(testDirectory, 'ghostDir/');
        expect(() => nonExistentDir.rename('shouldNotWork')).toThrow();
      });

      it('renames a deeply nested directory', () => {
        const nestedDir = new Directory(testDirectory, 'a/b/c/');
        nestedDir.create({ intermediates: true });
        nestedDir.rename('renamedC');
        expect(nestedDir.exists).toBe(true);
        expect(nestedDir.uri).toBe(testDirectory + 'a/b/renamedC/');
        const parent = new Directory(testDirectory, 'a/b/');
        const list = parent.list();
        expect(list.some((item) => item.uri === testDirectory + 'a/b/renamedC/')).toBe(true);
      });

      it('renames a directory and preserves directory metadata', () => {
        const dir = new Directory(testDirectory, 'metadataDir/');
        dir.create();
        const file = new File(dir, 'test.txt');
        file.writeSync('Test content');

        const originalSize = dir.size;

        dir.rename('metadataDirRenamed');

        expect(dir.size).toBe(originalSize);
      });

      it('throws an error when renaming to a file name that exists', () => {
        const dir = new Directory(testDirectory, 'dirToRename/');
        const file = new File(testDirectory, 'existingFile');
        dir.create();
        file.create();
        expect(() => dir.rename('existingFile')).toThrow();
      });

      it('throws an error when renaming to an empty string', () => {
        const dir = new Directory(testDirectory, 'dirToRename/');
        dir.create();
        expect(() => dir.rename('')).toThrow();
      });

      it('renames a directory and updates parent directory listing correctly', () => {
        const dir1 = new Directory(testDirectory, 'dir1/');
        const dir2 = new Directory(testDirectory, 'dir2/');
        dir1.create();
        dir2.create();

        dir1.rename('renamedDir1');

        const parentDir = new Directory(testDirectory);
        const contents = parentDir.list();
        const dirNames = contents.map((d) => d.name).sort();
        expect(dirNames).toEqual(['dir2', 'renamedDir1']);
      });
    });

    describe('Downloads files', () => {
      let originalTimeout: number;

      t.beforeAll(async () => {
        originalTimeout = t.jasmine.DEFAULT_TIMEOUT_INTERVAL;
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout * 10;
      });

      t.afterAll(() => {
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
      });

      it('downloads a file to a target file', async () => {
        const url = 'https://picsum.photos/id/237/200/300';
        const file = new File(testDirectory, 'image.jpeg');
        const output = await File.downloadFileAsync(url, file);
        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
      });

      it('downloads a file to a target directory', async () => {
        const url = 'https://picsum.photos/id/237/200/300';
        const directory = new Directory(testDirectory);
        const output = await File.downloadFileAsync(url, directory);

        const file = new File(
          testDirectory,
          Platform.OS === 'android' ? '300.jpg' : '237-200x300.jpg'
        );
        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
      });

      it('throws an error if destination file already exists', async () => {
        const url = 'https://picsum.photos/id/237/200/300';
        const file = new File(testDirectory, 'image.jpeg');
        file.create();
        let error: unknown;
        try {
          await File.downloadFileAsync(url, file);
        } catch (e) {
          error = e;
        }
        expect((error as Error).message.includes('Destination already exists')).toBe(true);
      });

      it('downloads file when headers are set', async () => {
        const url = 'https://picsum.photos/id/237/200/300';
        const file = new File(testDirectory, 'image.jpeg');
        const output = await File.downloadFileAsync(url, file, { headers: { Token: '1234' } });
        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
      });

      it('Supports downloading a file using bytes', async () => {
        const url = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';
        const md5 = '2942bfabb3d05332b66eb128e0842cff';
        const response = await fetch(url);
        const src = new File(testDirectory, 'file.pdf');
        src.writeSync(await response.bytes());
        expect(await src.digest('MD5')).toEqual(md5);
      });

      httpbin.it('reports download progress via onProgress callback', async () => {
        // Use a ~100KB file so progress events fire reliably
        const url = 'https://httpbin.io/bytes/102400';
        const file = new File(testDirectory, 'progress_test.bin');
        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        const output = await File.downloadFileAsync(url, file, {
          onProgress: (data) => {
            progressUpdates.push({ ...data });
          },
        });

        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
        // Should have received at least one progress update
        expect(progressUpdates.length).toBeGreaterThan(0);
        // Each update should have numeric fields
        for (const update of progressUpdates) {
          expect(typeof update.bytesWritten).toBe('number');
          expect(typeof update.totalBytes).toBe('number');
          expect(update.bytesWritten).toBeGreaterThan(0);
        }
        // The last update should have bytesWritten equal to file size
        const lastUpdate = progressUpdates[progressUpdates.length - 1];
        expect(lastUpdate.bytesWritten).toBe(file.size);
      });

      httpbin.it('reports monotonically increasing bytesWritten in progress', async () => {
        const url = 'https://httpbin.io/bytes/102400';
        const file = new File(testDirectory, 'progress_monotonic.bin');
        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        await File.downloadFileAsync(url, file, {
          onProgress: (data) => {
            progressUpdates.push({ ...data });
          },
        });

        expect(progressUpdates.length).toBeGreaterThan(0);
        for (let i = 1; i < progressUpdates.length; i++) {
          expect(progressUpdates[i].bytesWritten).toBeGreaterThanOrEqual(
            progressUpdates[i - 1].bytesWritten
          );
        }
      });

      httpbin.it('reports download task progress as numbers', async () => {
        const file = new File(testDirectory, 'download_task_progress.bin');
        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        await File.createDownloadTask('https://httpbin.io/bytes/102400', file, {
          onProgress: (data) => {
            progressUpdates.push({ ...data });
          },
        }).downloadAsync();

        expect(progressUpdates.length).toBeGreaterThan(1);
        for (const update of progressUpdates) {
          expect(typeof update.bytesWritten).toBe('number');
          expect(typeof update.totalBytes).toBe('number');
        }
      });

      httpbin.it('totalBytes matches content-length when server provides it', async () => {
        const url = 'https://httpbin.io/bytes/51200';
        const file = new File(testDirectory, 'progress_total.bin');
        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        await File.downloadFileAsync(url, file, {
          onProgress: (data) => {
            progressUpdates.push({ ...data });
          },
        });

        expect(progressUpdates.length).toBeGreaterThan(0);
        // httpbin.io sets content-length, so totalBytes should equal the requested size
        for (const update of progressUpdates) {
          expect(update.totalBytes).toBe(51200);
        }
      });

      httpbin.it('downloads with onProgress and custom headers together', async () => {
        const url = 'https://httpbin.io/bytes/10240';
        const file = new File(testDirectory, 'progress_headers.bin');
        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        const output = await File.downloadFileAsync(url, file, {
          headers: { 'X-Custom-Header': 'test-value' },
          onProgress: (data) => {
            progressUpdates.push({ ...data });
          },
        });

        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
        expect(progressUpdates.length).toBeGreaterThan(0);
      });

      httpbin.it('can cancel a download with AbortSignal', async () => {
        // Use a slow-streaming endpoint to ensure the download is still in-flight when we cancel.
        const url = 'https://httpbin.io/drip?numbytes=51200&duration=5&delay=0';
        const file = new File(testDirectory, 'cancel_test.bin');
        const controller = new AbortController();

        // Cancel after a short delay — the /drip endpoint streams over 5s so this is safe.
        setTimeout(() => controller.abort(), 100);

        let error: any;
        try {
          await File.downloadFileAsync(url, file, {
            signal: controller.signal,
          });
        } catch (e) {
          error = e;
        }

        expect(error).toBeDefined();
        expect(error.message).toBe('The operation was aborted.');
      });

      httpbin.it('rejects immediately when signal is already aborted', async () => {
        const url = 'https://httpbin.io/bytes/1024';
        const file = new File(testDirectory, 'already_aborted.bin');
        const controller = new AbortController();
        controller.abort();

        let error: any;
        try {
          await File.downloadFileAsync(url, file, {
            signal: controller.signal,
          });
        } catch (e) {
          error = e;
        }

        expect(error).toBeDefined();
        expect(error.message).toBe('The operation was aborted.');
        // File should not have been created
        expect(file.exists).toBe(false);
      });

      httpbin.it('can use onProgress and signal together', async () => {
        // /drip streams data over 5s, so progress events fire before the download completes.
        const url = 'https://httpbin.io/drip?numbytes=51200&duration=5&delay=0';
        const file = new File(testDirectory, 'progress_and_cancel.bin');
        const controller = new AbortController();
        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        // Cancel after we get the first progress event
        const cancelAfterProgress = (data: { bytesWritten: number; totalBytes: number }) => {
          progressUpdates.push({ ...data });
          if (progressUpdates.length >= 1) {
            controller.abort();
          }
        };

        let error: any;
        try {
          await File.downloadFileAsync(url, file, {
            signal: controller.signal,
            onProgress: cancelAfterProgress,
          });
        } catch (e) {
          error = e;
        }

        expect(error).toBeDefined();
        expect(error.message).toBe('The operation was aborted.');
        // Should have received at least one progress update before cancellation
        expect(progressUpdates.length).toBeGreaterThanOrEqual(1);
      });

      it('downloads without progress when no onProgress is set', async () => {
        // Ensure the basic path still works when no options are provided
        const url = 'https://picsum.photos/id/237/200/300';
        const file = new File(testDirectory, 'no_progress.jpeg');
        const output = await File.downloadFileAsync(url, file);
        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
      });

      httpbin.it('overwrites existing file with idempotent and onProgress', async () => {
        const url = 'https://httpbin.io/bytes/10240';
        const file = new File(testDirectory, 'idempotent_progress.bin');
        file.create();
        file.writeSync('existing content');

        const progressUpdates: { bytesWritten: number; totalBytes: number }[] = [];

        const output = await File.downloadFileAsync(url, file, {
          idempotent: true,
          onProgress: (data) => {
            progressUpdates.push({ ...data });
          },
        });

        expect(file.exists).toBe(true);
        expect(output.uri).toBe(file.uri);
        expect(file.size).toBe(10240);
        expect(progressUpdates.length).toBeGreaterThan(0);
      });
    });

    describe('Uploads files', () => {
      let originalTimeout: number;

      t.beforeAll(async () => {
        originalTimeout = t.jasmine.DEFAULT_TIMEOUT_INTERVAL;
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout * 10;
      });

      t.afterAll(() => {
        t.jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
      });

      // On iOS a background session used to terminate the app here, and a foreground session
      // uploaded an empty body.
      for (const sessionType of ['background', 'foreground'] as const) {
        it(`rejects an upload of a missing file (${sessionType} session)`, async () => {
          const file = new File(testDirectory, 'missing_upload.bin');
          expect(file.exists).toBe(false);

          let error: Error | null = null;
          try {
            await file.createUploadTask('https://httpbin.io/post', { sessionType }).uploadAsync();
          } catch (e) {
            error = e as Error;
          }
          expect(error?.message).toContain('File does not exist');
        });
      }

      httpbin.it('reports upload task progress as numbers', async () => {
        const file = new File(testDirectory, 'upload_progress.bin');
        file.create();
        file.writeSync(new Uint8Array(512 * 1024));
        const progressUpdates: { bytesSent: number; totalBytes: number }[] = [];

        const result = await file
          .createUploadTask('https://httpbin.io/post', {
            onProgress: (data) => {
              progressUpdates.push({ ...data });
            },
          })
          .uploadAsync();

        expect(result.status).toBe(200);
        expect(progressUpdates.length).toBeGreaterThan(1);
        for (const update of progressUpdates) {
          expect(typeof update.bytesSent).toBe('number');
          expect(typeof update.totalBytes).toBe('number');
        }
      });
    });

    describe('Computes file properties', () => {
      it('computes size', async () => {
        const file = new File(testDirectory, 'file.txt');
        file.writeSync('Hello world');
        expect(file.size).toBe(11);
      });

      it('creationTime is earlier than modificationTime or equal', async () => {
        const file = new File(
          testDirectory,
          'creationTime_is_earlier_than_modificationTime_or_equal.txt'
        );
        file.writeSync('Hello world');
        expect(file.creationTime).not.toBeNull();
        expect(file.modificationTime).not.toBeNull();
        expect(file.creationTime).toBeLessThanOrEqual(file.modificationTime!);
      });

      it('computes md5', async () => {
        const file = new File(testDirectory, 'file.txt');
        file.writeSync('Hello world');
        expect(file.md5).toBe('3e25960a79dbc69b674cd4ec67a72c62');
      });

      it('computes digest asynchronously', async () => {
        const file = new File(testDirectory, 'digest.txt');
        file.writeSync('Hello world');
        const expectedDigests: [FileDigestAlgorithm, string][] = [
          ['MD5', '3e25960a79dbc69b674cd4ec67a72c62'],
          ['SHA-1', '7b502c3a1f48c8609ae212cdfb639dee39673f5e'],
          ['SHA-256', '64ec88ca00b268e5ba1a35678a1b5316d212f4f366b2477232534a8aeca37f3c'],
          [
            'SHA-384',
            '9203b0c4439fd1e6ae5878866337b7c532acd6d9260150c80318e8ab8c27ce330189f8df94fb890df1d298ff360627e1',
          ],
          [
            'SHA-512',
            'b7f783baed8297f0db917462184ff4f08e69c2d5e5f79a942600f9725f58ce1f29c18139bf80b06c0fff2bdd34738452ecf40c488c22a7e3d80cdf6f9c1c0d47',
          ],
        ];
        for (const [algorithm, expected] of expectedDigests) {
          expect(await file.digest(algorithm)).toBe(expected);
        }
      });

      it('computes digest across multiple chunks', async () => {
        const bufferSize = 65536; // Update this if the bufferSize in FileSystemFile.swift/.kt are changed
        const file = new File(testDirectory, 'chunked-digest.txt');
        file.writeSync('a'.repeat(bufferSize + 10));

        expect(await file.digest('MD5')).toBe('dddb00524349012a468de4f34fd7bad3');
        expect(await file.digest('SHA-256')).toBe(
          '60a6f1743f9405aa728afbe26ac3b294914341e6aa867f4542c5c116cb816a4f'
        );
      });

      it('rejects digest for a nonexistent file', async () => {
        const file = new File(testDirectory, 'missing-digest.txt');
        let error: Error | null = null;
        try {
          await file.digest('MD5');
        } catch (caughtError) {
          error = caughtError as Error;
        }
        expect(error).not.toBeNull();
      });

      it('rejects digest when the path points to a directory', async () => {
        const directoryUri = `${testDirectory}digest-directory`;
        const directory = new Directory(directoryUri);
        directory.create();
        const file = new File(directoryUri);
        let error: Error | null = null;
        try {
          await file.digest('MD5');
        } catch (caughtError) {
          error = caughtError as Error;
        }
        expect(error).not.toBeNull();
      });

      it('returns zero size and null md5 for nonexistent files', async () => {
        const file = new File(testDirectory, 'file2.txt');
        expect(file.size).toBe(0);
        expect(file.md5).toBe(null);
      });
    });

    describe('Computes directory properties', () => {
      it('computes size', async () => {
        const dir = new Directory(testDirectory, 'directory');
        const file = new File(testDirectory, 'directory', 'file.txt');
        file.create({ intermediates: true });
        file.writeSync('Hello world');
        expect(dir.size).toBe(11);
      });
    });

    describe('Returns base64', () => {
      it('gets base64 of a file', async () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('Hello world');
        expect(await src.base64()).toBe('SGVsbG8gd29ybGQ=');
        expect(src.base64Sync()).toBe('SGVsbG8gd29ybGQ=');
      });
    });

    describe('Returns bytes', () => {
      it('gets file as a Uint8Array', async () => {
        const src = new File(testDirectory, 'file.txt');
        src.writeSync('Hello world');
        expect(src.bytesSync()).toEqual(
          new Uint8Array([72, 101, 108, 108, 111, 32, 119, 111, 114, 108, 100])
        );
      });
    });

    describe('Returns path info', () => {
      it('correctly if exists and is a directory', () => {
        const uri = testDirectory + 'correctly_if_exists_and_is_a_directory';
        const src = new Directory(uri);
        src.create();
        expect(Paths.info(uri)).toEqual({
          exists: true,
          isDirectory: true,
        });
      });

      it('correctly if exists and is not a directory', () => {
        const uri = testDirectory + 'correctly_if_exists_and_is_not_a_directory.txt';
        const src = new File(uri);
        src.create();
        expect(Paths.info(uri)).toEqual({
          exists: true,
          isDirectory: false,
        });
      });

      it('correctly if does not exist', () => {
        const uri = testDirectory + 'correctly_if_does_not_exist.txt';
        expect(Paths.info(uri)).toEqual({
          exists: false,
          isDirectory: null,
        });
      });
    });

    describe('Lists directory contents', () => {
      it('for newly created directories', () => {
        new File(testDirectory, 'file.txt').create();
        new Directory(testDirectory, 'directory').create();
        expect(new Directory(testDirectory).list()).toEqual([
          new File(testDirectory, 'file.txt'),
          new Directory(testDirectory, 'directory'),
        ]);
        expect(new Directory(testDirectory).list()[0] instanceof File).toBe(true);
      });
    });

    describe('JS-only properties for path manipulation', () => {
      it('return parentDirectory for files', () => {
        const file = new File(testDirectory, 'image.jpeg');
        expect(file.parentDirectory.uri).toBe(new Directory(testDirectory).uri);
      });
      it('return parentDirectory for directories', () => {
        const directory = new Directory(testDirectory, '/testdirectory/sampleDir');
        expect(directory.parentDirectory.parentDirectory.uri).toBe(
          new Directory(testDirectory).uri
        );
      });
      it('return extension for files', () => {
        expect(new File(testDirectory, 'image.jpeg').extension).toBe('.jpeg');
        expect(new File(testDirectory, 'image.pdf.jpeg').extension).toBe('.jpeg');
      });

      it('joins paths', () => {
        expect(Paths.join('file:///path', 'to', '..', 'file')).toBe('file:///path/file');
        expect(Paths.join(new Directory('file:///path'), 'to', '..', 'file')).toBe(
          'file:///path/file'
        );
      });

      it('joins paths in the File and Directory constructors', () => {
        expect(new File('file:///path', 'to', '..', 'file').uri).toBe('file:///path/file');
        expect(new Directory('file:///path', 'to', '..', 'directory').uri).toBe(
          'file:///path/directory/'
        );
      });
    });

    describe('Exposes common app directories', () => {
      it('exposes cache directory', () => {
        expect(Paths.cache instanceof Directory).toBe(true);
        expect(Paths.cache.uri).toBe(FS.cacheDirectory!);
      });
      it('exposes document directory', () => {
        expect(Paths.document instanceof Directory).toBe(true);
        expect(Paths.document.uri).toBe(FS.documentDirectory!);
      });
      it('can be easily used with joining paths', () => {
        const file = new File(Paths.document, 'file.txt');
        expect(file.uri).toBe(FS.documentDirectory + 'file.txt');
      });
    });

    describe('When getting file info', () => {
      it('executes correctly', () => {
        const url = `${testDirectory}execute_correctly.txt`;
        const src = new File(url);
        src.create();
        src.writeSync('Hello World');
        const result = src.info({ md5: true });
        expect(result.exists).toBe(true);
        if (result.exists) {
          const { uri, size, modificationTime, creationTime, md5 } = result;
          expect(modificationTime).not.toBeNull();
          expect(creationTime).not.toBeNull();
          expect(md5).not.toBeNull();
          expect(uri).toBe(url);
          expect(size).toBe(11);
        }
      });
      it('executes correctly when options are undefined', () => {
        const url = `${testDirectory}executes_correctly_when_options_are_undefined.txt`;
        const src = new File(url);
        src.writeSync('Hello World');
        const result = src.info();
        if (result.exists) {
          expect(result.md5).toBeNull();
        }
      });
      it('returns exists false if file does not exist', () => {
        const url = `${testDirectory}returns_exists_false_if_file_does_not_exist.txt`;
        const src = new File(url);
        src.writeSync('Hello world');
        src.delete();
        const result = src.info();
        expect(result.exists).toBe(false);
      });
    });
    describe('When getting directory info', () => {
      it('executes correctly on an empty directory', () => {
        const url = `${testDirectory}executes_correctly_on_an_empty_directory/`;
        const src = new Directory(url);
        src.create();

        const result = src.info();

        expect(result.exists).toBe(true);
        expect(result.modificationTime).not.toBeNull();
        expect(result.creationTime).not.toBeNull();
        expect(result.uri).toBe(url);
        expect(result.size).toBe(0);
      });
      it('executes correctly on a non empty directory', () => {
        const url = `${testDirectory}executes_correctly_on_a_non_empty_directory/`;
        const src = new Directory(url);
        src.create();
        const file = new File(`${url}1.txt`);
        file.writeSync('Hello world');

        const result = src.info();

        expect(result.exists).toBe(true);
        expect(result.modificationTime).not.toBeNull();
        expect(result.creationTime).not.toBeNull();
        expect(result.files).toContain('1.txt');
        expect(result.uri).toBe(url);
        expect(result.size).toBe(11);
      });
      it('returns exists false if a directory does not exist', () => {
        const url = `${testDirectory}returns_exists_false_if_a_file_does_not_exist`;
        const src = new Directory(url);
        src.create();
        src.delete();

        const result = src.info();

        expect(result.exists).toBe(false);
      });
    });
    addAppleAppGroupsTestSuiteAsync({ describe, expect, it, ...t });
  });

  describe('Exposes total filesystem sizes', () => {
    it('Returns total filesystem space', () => {
      expect(Paths.totalDiskSpace > 100000).toBe(true);
    });
    it('Returns available filesystem space', () => {
      expect(Paths.availableDiskSpace > 100000).toBe(true);
    });
  });

  describe('Exposes file handles', () => {
    it('Allows opening files', () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('Hello world');
      const handle = src.open();
      expect(handle.readBytesSync(4)).toEqual(new Uint8Array([72, 101, 108, 108])); // Hell
      expect(handle.readBytesSync(4)).toEqual(new Uint8Array([111, 32, 119, 111])); // o wo
      handle.offset = 2;
      expect(handle.readBytesSync(2)).toEqual(new Uint8Array([108, 108])); // ll
      expect(handle.offset).toBe(4);
      handle.close();
    });

    it('Resets position on close', () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');
      let handle = src.open();
      expect(handle.readBytesSync(1)).toEqual(new Uint8Array([97])); // a
      handle.close();
      handle = src.open();
      expect(handle.readBytesSync(1)).toEqual(new Uint8Array([97])); // a
      handle.close();
    });

    it('Throws on reading from closed handle', () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');
      const handle = src.open();
      expect(handle.readBytesSync(1)).toEqual(new Uint8Array([97])); // a
      handle.close();
      expect(() => handle.readBytesSync(1)).toThrow();
    });

    it('Can open multiple handles to the same file', () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');
      const handle = src.open();
      const handle2 = src.open();
      expect(handle.readBytesSync(1)).toEqual(new Uint8Array([97])); // a
      expect(handle2.readBytesSync(1)).toEqual(new Uint8Array([97])); // a
    });

    it('Returns null offset on closed handle', () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');
      const handle = src.open();
      handle.close();
      expect(handle.offset).toBe(null);
    });

    it('Returns null size on closed handle', () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');
      const handle = src.open();
      handle.close();
      expect(handle.size).toBe(null);
    });

    it('Returns smaller than expected array when reading end of file', () => {
      const src = new File(testDirectory, 'file.txt');
      src.create();
      const handle = src.open();
      expect(handle.readBytesSync(2)).toEqual(new Uint8Array([])); // a
      handle.close();
      src.writeSync('abcde');
      const handle2 = src.open();
      expect(handle2.readBytesSync(1)).toEqual(new Uint8Array([97])); // a
      handle2.close();
    });

    it('Advances offset by the bytes actually read at the end of the file', () => {
      const src = new File(testDirectory, 'short-read.txt');
      src.writeSync('abcde');
      const handle = src.open();
      handle.offset = 3;
      expect(handle.readBytesSync(10)).toEqual(new Uint8Array([100, 101])); // de
      expect(handle.offset).toBe(5);
      expect(handle.readBytesSync(1)).toEqual(new Uint8Array([]));
      expect(handle.offset).toBe(5);
      handle.close();
    });

    it('Keeps offset unchanged after a failed write', () => {
      const src = new File(testDirectory, 'failed-write.txt');
      src.writeSync('abcde');
      const handle = src.open(FileMode.ReadOnly);
      handle.readBytesSync(2);
      expect(() => handle.writeBytesSync(new Uint8Array([65]))).toThrow();
      expect(handle.offset).toBe(2);
      handle.close();
    });

    it('Reports size while open in Truncate mode', () => {
      const src = new File(testDirectory, 'truncate-size.txt');
      src.writeSync('Old content');
      const handle = src.open(FileMode.Truncate);
      expect(handle.size).toBe(0);
      handle.writeBytesSync(new Uint8Array([78, 101, 119])); // New
      expect(handle.size).toBe(3);
      expect(handle.offset).toBe(3);
      handle.close();
    });

    it('Starts at the end of the file in Append mode', () => {
      const src = new File(testDirectory, 'append-offset.txt');
      src.writeSync('Hello');
      const handle = src.open(FileMode.Append);
      expect(handle.offset).toBe(5);
      handle.writeBytesSync(new Uint8Array([33])); // !
      expect(handle.offset).toBe(6);
      expect(handle.size).toBe(6);
      handle.close();
      expect(src.textSync()).toBe('Hello!');
    });

    it('Reads nothing from an offset past the end of the file', () => {
      const src = new File(testDirectory, 'past-eof.txt');
      src.writeSync('abc');
      const handle = src.open();
      handle.offset = 100;
      expect(handle.readBytesSync(2)).toEqual(new Uint8Array([]));
      expect(handle.offset).toBe(100);
      handle.close();
    });

    it('Keeps a pending async write intact while size is read', async () => {
      const src = new File(testDirectory, 'write-race.txt');
      src.create();
      const handle = src.open();
      const payload = new Uint8Array(64 * 1024).fill(120); // 'x'
      const pending = handle.writeBytes(payload);
      expect(typeof handle.size).toBe('number');
      await pending;
      expect(handle.offset).toBe(payload.length);
      expect(handle.size).toBe(payload.length);
      handle.close();
      expect(src.size).toBe(payload.length);
    });

    it('Runs concurrent async reads in call order', async () => {
      const src = new File(testDirectory, 'read-race.txt');
      src.writeSync('abcdef');
      const handle = src.open();
      const [first, second] = await Promise.all([handle.readBytes(2), handle.readBytes(2)]);
      expect(first).toEqual(new Uint8Array([97, 98])); // ab
      expect(second).toEqual(new Uint8Array([99, 100])); // cd
      expect(handle.offset).toBe(4);
      handle.close();
    });

    it('Lets a pending async read finish when close() is called before it settles', async () => {
      const src = new File(testDirectory, 'close-race.txt');
      src.writeSync('abcdef');
      const handle = src.open();
      const pending = handle.readBytes(3);
      handle.close();
      expect(handle.offset).toBe(null);
      expect(await pending).toEqual(new Uint8Array([97, 98, 99])); // abc
      expect(handle.size).toBe(null);
      expect(() => handle.readBytesSync(1)).toThrow();
    });

    it('Lets a pending async write finish when close() is called before it settles', async () => {
      const src = new File(testDirectory, 'close-race-write.txt');
      src.create();
      const handle = src.open();
      const pending = handle.writeBytes(new Uint8Array(256 * 1024).fill(121)); // 'y'
      handle.close();
      await pending;
      expect(src.size).toBe(256 * 1024);
    });

    it('Cancels a ReadableStream while a read is pending', async () => {
      const src = new File(testDirectory, 'cancel-stream.txt');
      src.writeSync('abcdefghij'.repeat(1000));
      const reader = src.readableStream().getReader();
      const pending = reader.read();
      await reader.cancel();
      const result = await pending;
      expect(result.done === true || result.value?.length === 1024).toBe(true);
    });

    it('Reads a file in chunks', () => {
      const src = new File(testDirectory, 'abcs.txt');
      const alphabet = 'abcdefghijklmnopqrstuvwxyz';
      src.writeSync(alphabet.repeat(1000) + 'ending');
      const handle = src.open();
      for (let i = 0; i < 250; i++) {
        const chunk = handle.readBytesSync(26 * 4);
        expect(chunk.length).toBe(26 * 4);
        expect(String.fromCharCode(...chunk)).toBe(alphabet.repeat(4));
      }
      const chunk = handle.readBytesSync(100);
      expect(chunk.length).toBe(6);
      expect(String.fromCharCode(...chunk)).toBe('ending');
      handle.close();
    });

    it('Reads from a file handle asynchronously', async () => {
      const src = new File(testDirectory, 'file_async.txt');
      await src.write('abcde');
      const handle = src.open();
      expect(await handle.readBytes(2)).toEqual(new Uint8Array([97, 98])); // ab
      handle.close();
    });

    it('Writes to a file handle', () => {
      const src = new File(testDirectory, 'abcs.txt');
      const alphabet = 'abcdefghijklmnopqrstuvwxyz';
      src.create();
      const handle = src.open();
      for (let i = 0; i < 10; i++) {
        handle.writeBytesSync(
          new Uint8Array(
            alphabet
              .repeat(4)
              .split('')
              .map((char) => char.charCodeAt(0))
          )
        );
      }
      expect(handle.readBytesSync(26 * 4).length).toBe(0);
      handle.offset = 0;
      expect(handle.readBytesSync(26 * 4).length).toBe(26 * 4);
      handle.close();
      expect(src.textSync()).toBe(alphabet.repeat(4 * 10));
    });

    it('Writes to a file handle asynchronously', async () => {
      const src = new File(testDirectory, 'file_async.txt');
      src.create();
      const handle = src.open();
      await handle.writeBytes(new Uint8Array([72, 105])); // Hi
      handle.close();
      expect(src.textSync()).toBe('Hi');
    });

    it('Reads at a position without moving the offset', async () => {
      const src = new File(testDirectory, 'positional.txt');
      src.writeSync('abcdef');
      const handle = src.open(FileMode.ReadOnly);
      handle.readBytesSync(1);
      expect(handle.readBytesSync(2, { at: 4 })).toEqual(new Uint8Array([101, 102])); // ef
      const second = handle.readBytes(2, { at: 2 });
      const first = handle.readBytes(2, { at: 0 });
      expect(await second).toEqual(new Uint8Array([99, 100])); // cd
      expect(await first).toEqual(new Uint8Array([97, 98])); // ab
      expect(handle.offset).toBe(1);
      handle.close();
    });

    it('Fills a typed array view in place with readIntoSync', () => {
      const src = new File(testDirectory, 'read-into.txt');
      src.writeSync('abcdef');
      const handle = src.open(FileMode.ReadOnly);
      const backing = new ArrayBuffer(12);
      const view = new Uint8Array(backing, 4, 4);
      expect(handle.readIntoSync(view, { at: 1 })).toBe(4);
      expect(Array.from(new Uint8Array(backing))).toEqual([
        0, 0, 0, 0, 98, 99, 100, 101, 0, 0, 0, 0,
      ]);
      const tail = new Uint8Array(4).fill(255);
      expect(handle.readIntoSync(tail, { at: 4 })).toBe(2);
      expect(Array.from(tail)).toEqual([101, 102, 255, 255]);
      expect(handle.readIntoSync(tail, { at: 6 })).toBe(0);
      expect(handle.offset).toBe(0);
      handle.close();
    });

    it('Reuses one buffer across readInto calls', async () => {
      const src = new File(testDirectory, 'read-into-reuse.txt');
      src.writeSync('abcdefgh');
      const handle = src.open(FileMode.ReadOnly);
      const buffer = new Uint8Array(2);
      const seen: string[] = [];
      for (let at = 0; at < 8; at += 2) {
        expect(await handle.readInto(buffer, { at })).toBe(2);
        seen.push(String.fromCharCode(...buffer));
      }
      expect(seen).toEqual(['ab', 'cd', 'ef', 'gh']);
      expect(handle.readIntoSync(buffer)).toBe(2);
      expect(String.fromCharCode(...buffer)).toBe('ab');
      expect(handle.offset).toBe(2);
      handle.close();
    });

    it('Writes at a position without moving the offset', async () => {
      const src = new File(testDirectory, 'positional-write.txt');
      src.writeSync('abcd');
      const handle = src.open(FileMode.ReadWrite);
      handle.writeBytesSync(new Uint8Array([90]), { at: 1 }); // Z
      await handle.writeBytes(new Uint8Array([33]), { at: 6 }); // !
      expect(handle.offset).toBe(0);
      expect(handle.readBytesSync(7, { at: 0 })).toEqual(
        new Uint8Array([97, 90, 99, 100, 0, 0, 33])
      );
      handle.close();
    });

    describe('It supports different FileMode options', () => {
      it('opens in ReadOnly mode and reads data', () => {
        const src = new File(testDirectory, 'mode-read.txt');
        src.writeSync('Hello');
        const handle = src.open(FileMode.ReadOnly);
        expect(handle.readBytesSync(5)).toEqual(new Uint8Array([72, 101, 108, 108, 111]));
        handle.close();
      });

      it('throws when writing to a ReadOnly handle', () => {
        const src = new File(testDirectory, 'mode-read-only.txt');
        src.writeSync('Hello');
        const handle = src.open(FileMode.ReadOnly);
        expect(() => handle.writeBytesSync(new Uint8Array([65]))).toThrow();
        handle.close();
      });

      it('opens in WriteOnly mode and writes data', () => {
        const src = new File(testDirectory, 'mode-write.txt');
        src.create();
        const handle = src.open(FileMode.WriteOnly);
        handle.writeBytesSync(new Uint8Array([72, 105])); // Hi
        handle.close();
        expect(src.textSync()).toBe('Hi');
      });

      it('throws when reading from a WriteOnly handle', () => {
        const src = new File(testDirectory, 'mode-write-only.txt');
        src.create();
        const handle = src.open(FileMode.WriteOnly);
        expect(() => handle.readBytesSync(1)).toThrow();
        handle.close();
      });

      it('opens in ReadWrite mode and supports both reading and writing', () => {
        const src = new File(testDirectory, 'mode-rw.txt');
        src.writeSync('Hello');
        const handle = src.open(FileMode.ReadWrite);
        expect(handle.readBytesSync(5)).toEqual(new Uint8Array([72, 101, 108, 108, 111]));
        handle.offset = 0;
        handle.writeBytesSync(new Uint8Array([87, 111, 114, 108, 100])); // World
        handle.close();
        expect(src.textSync()).toBe('World');
      });

      it('opens in Append mode and appends data', () => {
        const src = new File(testDirectory, 'mode-append.txt');
        src.writeSync('Hello');
        const handle = src.open(FileMode.Append);
        handle.writeBytesSync(new Uint8Array([32, 87, 111, 114, 108, 100])); // ' World'
        handle.close();
        expect(src.textSync()).toBe('Hello World');
      });

      it('opens in Truncate mode and wipes existing content', () => {
        const src = new File(testDirectory, 'mode-truncate.txt');
        src.writeSync('Old content');
        const handle = src.open(FileMode.Truncate);
        expect(handle.size).toBe(0);
        handle.writeBytesSync(new Uint8Array([78, 101, 119])); // New
        handle.close();
        expect(src.textSync()).toBe('New');
      });
    });

    it('Provides a ReadableStream', async () => {
      const src = new File(testDirectory, 'abcs.txt');
      const alphabet = 'abcdefghijklmnopqrstuvwxyz';
      src.writeSync(alphabet);
      const stream = src.readableStream();
      for await (const chunk of stream) {
        expect(chunk[0]).toBe(alphabet.charCodeAt(0));
      }
    });

    it('Provides a ReadableStream with byob support', async () => {
      const src = new File(testDirectory, 'abcs.txt');
      const alphabet = 'abcdefghij'.repeat(1000);
      src.writeSync(alphabet);
      const stream = src.readableStream();
      const array1 = new Uint8Array(5000);
      const array2 = new Uint8Array(5000);
      const array3 = new Uint8Array(50);
      const reader = stream.getReader({ mode: 'byob' });
      expect((await reader.read(array1)).done).toBe(false);
      const result = await reader.read(array2);
      expect(result.done).toBe(false);
      expect(result.value?.[4999]).toBe(alphabet.charCodeAt(9999));

      const result2 = await reader.read(array3);
      expect(result2.done).toBe(true);
      expect(result2.value?.length).toBe(0);
    });

    it('Provides a WriteableStream', async () => {
      const src = new File(testDirectory, 'abcs.txt');
      src.create();
      const writable = src.writableStream();
      const alphabet = 'abcdefghij'.repeat(10);
      const writer = writable.getWriter();
      await writer.write(new Uint8Array(alphabet.split('').map((char) => char.charCodeAt(0))));
      writer.close();
      expect(src.textSync()).toBe(alphabet);
    });

    it('Returns correct file type', async () => {
      const asset = await Asset.fromModule(require('../assets/qrcode_expo.jpg')).downloadAsync();
      const src = new File(requireNotNull(asset.localUri));
      expect(src.type).toBe('image/jpeg');
      const src2 = new File(testDirectory, 'file.txt');
      src2.writeSync('abcde');
      expect(src2.type).toBe('text/plain');
    });

    // You can also use something like container twostoryrobot/simple-file-upload to test if the file is saved correctly
    httpbin.it('Supports sending a file using blob', async () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');

      const response = await fetch('https://httpbin.io/anything', {
        method: 'POST',
        body: src,
      });
      const body = await response.json();
      expect(body.data).toEqual('abcde');
    });

    // You can also use this docker image: twostoryrobot/simple-file-upload to test e2e blob upload.
    httpbin.it('Supports sending a file using blob with formdata', async () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');

      const formData = new FormData();

      formData.append('data', src);

      const response = await fetch('https://httpbin.io/anything', {
        method: 'POST',
        body: formData,
      });
      const body = await response.json();
      expect(body.files.data[0]).toEqual('abcde');
    });

    httpbin.it('Supports sending a named file blob using blob with formdata', async () => {
      const src = new File(testDirectory, 'file.txt');
      src.writeSync('abcde');

      const formData = new FormData();

      formData.append('data', src, 'FileName.txt');

      const response = await fetch('https://httpbin.io/anything', {
        method: 'POST',
        body: formData,
      });
      const body = await response.json();
      // TODO: This is the expected behavior, but following [spec](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#create-an-entry)
      // would require us to create a new File object when setting filename – we could make it work only if File is available in (global.expo)
      // expect(body.data.match(/filename="([^"]+)"/)[1]).toEqual('FileName.txt');

      // this is invalid
      expect(body.data.match(/filename="([^"]+)"/)[1]).toEqual('file.txt');
    });
  });

  addAppleAppGroupsTestSuiteAsync({ describe, expect, it, ...t });
}

function addAppleAppGroupsTestSuiteAsync({ describe, expect, it, ...t }: JasmineInterface) {
  const firstContainer = Object.values(Paths.appleSharedContainers)?.[0];
  const sharedContainerTestDir = firstContainer ? firstContainer.uri + 'test/' : null;
  const scopedIt = sharedContainerTestDir ? it : t.xit;

  describe('Apple App Group', () => {
    t.beforeEach(async () => {
      if (sharedContainerTestDir) {
        await FS.makeDirectoryAsync(sharedContainerTestDir, { intermediates: true });
      }
    });

    t.afterEach(async () => {
      if (sharedContainerTestDir) {
        await FS.deleteAsync(sharedContainerTestDir, { idempotent: true });
      }
    });

    scopedIt('Writes a string to a file reference', () => {
      const containerDir = requireNotNull(sharedContainerTestDir);
      const outputFile = new File(containerDir, 'file.txt');
      expect(outputFile.exists).toBe(false);
      outputFile.writeSync('Hello world');
      expect(outputFile.exists).toBe(true);
    });

    scopedIt('Deletes a file reference', () => {
      const containerDir = requireNotNull(sharedContainerTestDir);
      const outputFile = new File(containerDir, 'file3.txt');
      outputFile.writeSync('Hello world');
      expect(outputFile.exists).toBe(true);

      outputFile.delete();
      expect(outputFile.exists).toBe(false);
    });

    scopedIt('Creates a folder', () => {
      const containerDir = requireNotNull(sharedContainerTestDir);
      const folder = new Directory(containerDir, 'newFolder');
      folder.create();
      expect(folder.exists).toBe(true);
    });

    scopedIt('Deletes a folder', () => {
      const containerDir = requireNotNull(sharedContainerTestDir);
      const folder = new Directory(containerDir, 'newFolder');
      folder.create();
      expect(folder.exists).toBe(true);

      folder.delete();
      expect(folder.exists).toBe(false);
    });
  });
}
