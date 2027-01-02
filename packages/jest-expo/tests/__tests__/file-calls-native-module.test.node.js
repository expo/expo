const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { fileCallsNativeModule } = require('../../src/preset/fileCallsNativeModule');

let tempDir;
let fileCounter = 0;

function writeTempFile(contents) {
  fileCounter += 1;
  const fileName = path.join(tempDir, `frame-${fileCounter}.js`);
  fs.writeFileSync(fileName, contents);
  return fileName;
}

beforeAll(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-expo-lookup-'));
});

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('reads each file once per module name across repeated lookups', () => {
  const fileName = writeTempFile("const mod = requireNativeModule('ExpoFoo');\n");
  const readSpy = jest.spyOn(fs, 'readFileSync');

  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(true);

  const reads = readSpy.mock.calls.filter(([readPath]) => readPath === fileName);
  expect(reads).toHaveLength(1);
});

it('keeps results for different module names in the same file independent', () => {
  const fileName = writeTempFile("const mod = requireNativeModule('ExpoFoo');\n");

  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(fileName, 'ExpoBar')).toBe(false);
  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(fileName, 'ExpoBar')).toBe(false);
});

it('matches the optional and generic call forms', () => {
  const optionalFile = writeTempFile('const mod = requireOptionalNativeModule("ExpoFoo");\n');
  const genericFile = writeTempFile(
    "const mod = requireNativeModule<ExpoFooModule>('ExpoFoo');\n"
  );
  const otherGenericFile = writeTempFile(
    "const mod = requireNativeModule<SomeOtherType>('ExpoFoo');\n"
  );
  const spacedFile = writeTempFile("const mod = requireNativeModule ( 'ExpoFoo' );\n");
  const optionalGenericFile = writeTempFile(
    "const mod = requireOptionalNativeModule<ExpoFooModule> ( 'ExpoFoo' );\n"
  );

  expect(fileCallsNativeModule(optionalFile, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(genericFile, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(otherGenericFile, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(spacedFile, 'ExpoFoo')).toBe(true);
  expect(fileCallsNativeModule(optionalGenericFile, 'ExpoFoo')).toBe(true);
});

it('returns false for a file that never calls requireNativeModule', () => {
  const fileName = writeTempFile('const answer = 42;\n');

  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(false);
  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(false);
});

it('returns false for a missing file without reading it', () => {
  const fileName = path.join(tempDir, 'does-not-exist.js');
  const readSpy = jest.spyOn(fs, 'readFileSync');

  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(false);
  expect(fileCallsNativeModule(fileName, 'ExpoFoo')).toBe(false);

  const reads = readSpy.mock.calls.filter(([readPath]) => readPath === fileName);
  expect(reads).toHaveLength(0);
});

it('does not cache a read error', () => {
  // A directory exists but cannot be read as a file, so every call throws,
  // matching the uncached behavior.
  expect(() => fileCallsNativeModule(tempDir, 'ExpoFoo')).toThrow();
  expect(() => fileCallsNativeModule(tempDir, 'ExpoFoo')).toThrow();
});
