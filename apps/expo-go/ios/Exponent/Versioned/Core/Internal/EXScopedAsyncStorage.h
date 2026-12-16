// Copyright 2015-present 650 Industries. All rights reserved.

#import <AsyncStorage/AsyncStorage.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * AsyncStorage for one experience. Databases made with `createAsyncStorage` get a scoped name.
 * The default export (the `legacy_` methods) reads and writes the async-storage 2.x files in
 * `legacyStorageDirectory`, so the data of earlier Expo Go versions stays available.
 */
@interface EXScopedAsyncStorage : AsyncStorage

- (instancetype)initWithScopeKey:(NSString *)scopeKey
          legacyStorageDirectory:(NSString *)legacyStorageDirectory;

@end

NS_ASSUME_NONNULL_END
