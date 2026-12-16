// Copyright 2015-present 650 Industries. All rights reserved.

#import "EXScopedAsyncStorage.h"

#import <React/RCTUtils.h>

// The async-storage 2.x file format. Do not change these values, or stored data is lost.
// `manifest.json` maps each key to its value. A value longer than the threshold is in a file
// named with the MD5 hash of the key, and the manifest has `null` for that key.
static NSString *const EXManifestFileName = @"manifest.json";
static const NSUInteger EXInlineValueThreshold = 1024;

static BOOL EXValidateKeys(NSArray *keys, NSError **error)
{
  for (id key in keys) {
    if (![key isKindOfClass:NSString.class] || [key length] == 0) {
      *error = [NSError errorWithDomain:@"AsyncStorageError"
                                   code:0
                               userInfo:@{NSLocalizedDescriptionKey: @"Invalid key - must be a string with at least one character."}];
      return NO;
    }
  }
  return YES;
}

@implementation EXScopedAsyncStorage {
  NSString *_scope;
  NSString *_directory;
  NSMutableDictionary<NSString *, id> *_manifest;
  dispatch_queue_t _queue;
}

- (instancetype)initWithScopeKey:(NSString *)scopeKey
          legacyStorageDirectory:(NSString *)legacyStorageDirectory
{
  if (self = [super init]) {
    _scope = [@"scoped-experience-" stringByAppendingString:RCTMD5Hash(scopeKey)];
    _directory = legacyStorageDirectory;
    _queue = dispatch_queue_create("host.exp.exponent.asyncstorage", DISPATCH_QUEUE_SERIAL);
  }
  return self;
}

- (NSString *)_scoped:(NSString *)dbName
{
  // The name becomes a part of a file path. The encoding removes path separators.
  NSCharacterSet *allowed = NSCharacterSet.alphanumericCharacterSet;
  return [NSString stringWithFormat:@"%@-%@", _scope, [dbName stringByAddingPercentEncodingWithAllowedCharacters:allowed]];
}

- (void)getValues:(NSString *)dbName
             keys:(NSArray *)keys
          resolve:(RCTPromiseResolveBlock)resolve
           reject:(RCTPromiseRejectBlock)reject
{
  [super getValues:[self _scoped:dbName] keys:keys resolve:resolve reject:reject];
}

- (void)setValues:(NSString *)dbName
           values:(NSArray *)values
          resolve:(RCTPromiseResolveBlock)resolve
           reject:(RCTPromiseRejectBlock)reject
{
  [super setValues:[self _scoped:dbName] values:values resolve:resolve reject:reject];
}

- (void)removeValues:(NSString *)dbName
                keys:(NSArray *)keys
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  [super removeValues:[self _scoped:dbName] keys:keys resolve:resolve reject:reject];
}

- (void)getKeys:(NSString *)dbName
        resolve:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject
{
  [super getKeys:[self _scoped:dbName] resolve:resolve reject:reject];
}

- (void)clearStorage:(NSString *)dbName
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  [super clearStorage:[self _scoped:dbName] resolve:resolve reject:reject];
}

#pragma mark - Legacy storage

- (void)_legacy:(id _Nullable (^)(NSError **error))block
        resolve:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(_queue, ^{
    NSError *error;
    id result = [self _loadManifest:&error] ? block(&error) : nil;
    if (error) {
      NSError *legacyError = [NSError errorWithDomain:@"AsyncStorageError"
                                                 code:error.code
                                             userInfo:@{@"type": @"LegacyStorageException"}];
      reject(@"AsyncStorageError", error.localizedDescription, legacyError);
    } else {
      resolve(result);
    }
  });
}

- (BOOL)_loadManifest:(NSError **)error
{
  if (![NSFileManager.defaultManager createDirectoryAtPath:_directory
                               withIntermediateDirectories:YES
                                                attributes:nil
                                                     error:error]) {
    return NO;
  }
  if (_manifest) {
    return YES;
  }
  NSString *path = [_directory stringByAppendingPathComponent:EXManifestFileName];
  if ([NSFileManager.defaultManager fileExistsAtPath:path]) {
    // The file can exist and not be readable (data protection on a locked device).
    // Do not make a new manifest then, because the next write would erase the data.
    NSString *serialized = [NSString stringWithContentsOfFile:path
                                                     encoding:NSUTF8StringEncoding
                                                        error:error];
    if (!serialized) {
      return NO;
    }
    _manifest = RCTJSONParseMutable(serialized, nil);
  }
  _manifest = _manifest ?: [NSMutableDictionary new];
  return YES;
}

- (BOOL)_writeManifest:(NSError **)error
{
  return [RCTJSONStringify(_manifest, error)
      writeToFile:[_directory stringByAppendingPathComponent:EXManifestFileName]
       atomically:YES
         encoding:NSUTF8StringEncoding
            error:error];
}

- (NSString *)_filePathForKey:(NSString *)key
{
  return [_directory stringByAppendingPathComponent:RCTMD5Hash(key)];
}

- (void)_removeFileForKey:(NSString *)key
{
  if (_manifest[key] == NSNull.null) {
    [NSFileManager.defaultManager removeItemAtPath:[self _filePathForKey:key] error:nil];
  }
}

- (void)legacy_multiGet:(NSArray *)keys
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [self _legacy:^id(NSError **error) {
    if (!EXValidateKeys(keys, error)) {
      return nil;
    }
    NSMutableArray *result = [NSMutableArray arrayWithCapacity:keys.count];
    for (NSString *key in keys) {
      id value = self->_manifest[key];
      if (value == NSNull.null) {
        NSString *path = [self _filePathForKey:key];
        value = nil;
        if ([NSFileManager.defaultManager fileExistsAtPath:path]) {
          value = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:error];
          if (!value) {
            return nil;
          }
        }
      }
      [result addObject:@[key, value ?: NSNull.null]];
    }
    return result;
  } resolve:resolve reject:reject];
}

- (void)legacy_multiSet:(NSArray *)kvPairs
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [self _legacy:^id(NSError **error) {
    for (NSArray *pair in kvPairs) {
      if (![pair isKindOfClass:NSArray.class] || pair.count != 2 || ![pair[1] isKindOfClass:NSString.class]) {
        *error = [NSError errorWithDomain:@"AsyncStorageError"
                                     code:0
                                 userInfo:@{NSLocalizedDescriptionKey: @"Invalid entry - must be a [key, value] pair of strings."}];
        return nil;
      }
      if (!EXValidateKeys(@[pair[0]], error)) {
        return nil;
      }
    }
    for (NSArray<NSString *> *pair in kvPairs) {
      NSString *key = pair[0];
      NSString *value = pair[1];
      if (value.length <= EXInlineValueThreshold) {
        [self _removeFileForKey:key];
        self->_manifest[key] = value;
      } else if ([value writeToFile:[self _filePathForKey:key]
                         atomically:YES
                           encoding:NSUTF8StringEncoding
                              error:error]) {
        self->_manifest[key] = NSNull.null;
      } else {
        break;
      }
    }
    NSError *manifestError;
    if (![self _writeManifest:&manifestError] && !*error) {
      *error = manifestError;
    }
    return nil;
  } resolve:resolve reject:reject];
}

- (void)legacy_multiRemove:(NSArray *)keys
                   resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject
{
  [self _legacy:^id(NSError **error) {
    if (!EXValidateKeys(keys, error)) {
      return nil;
    }
    for (NSString *key in keys) {
      [self _removeFileForKey:key];
      [self->_manifest removeObjectForKey:key];
    }
    [self _writeManifest:error];
    return nil;
  } resolve:resolve reject:reject];
}

// The 3.x iOS implementation does not merge. Its JavaScript API has no merge method.
- (void)legacy_multiMerge:(NSArray *)kvPairs
                  resolve:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject
{
  resolve(nil);
}

- (void)legacy_getAllKeys:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self _legacy:^id(NSError **error) {
    return self->_manifest.allKeys;
  } resolve:resolve reject:reject];
}

- (void)legacy_clear:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self _legacy:^id(NSError **error) {
    [self->_manifest removeAllObjects];
    [NSFileManager.defaultManager removeItemAtPath:self->_directory error:error];
    return nil;
  } resolve:resolve reject:reject];
}

@end
