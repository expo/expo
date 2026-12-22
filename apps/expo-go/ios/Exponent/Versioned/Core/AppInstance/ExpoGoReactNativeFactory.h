#import <ExpoModulesCore/ExpoModulesCore.h>
#import <Expo/RCTAppDelegateUmbrella.h>

@protocol RCTHostDelegate;
@protocol RCTHostRuntimeDelegate;

@interface ExpoGoReactNativeFactory : RCTReactNativeFactory <RCTHostDelegate, RCTHostRuntimeDelegate>

@end

#ifdef DEBUG
NS_ASSUME_NONNULL_BEGIN

@interface EXWebViewScopeTestSupport : NSObject

+ (void)registerWebViewScopeProvider;
+ (NSDictionary<NSString *, id> *)providerSnapshotForURL:(NSURL *)url;
+ (NSDictionary<NSString *, id> *)dataStorePropertiesFromProvider;
+ (NSURL *)sanitizedReadAccessURLForFileURL:(NSURL *)fileURL
                    allowingReadAccessToURL:(nullable NSString *)allowingReadAccessToURL;
+ (nullable NSURL *)sanitizedHTMLBaseURL:(nullable NSURL *)baseURL;
+ (nullable NSURL *)normalizedScopedFileURL:(NSURL *)url;
+ (NSDictionary<NSString *, id> *)visitBlockedFileSourceWithURLString:(NSString *)urlString;
+ (NSDictionary<NSString *, id> *)decidePolicyForFileNavigationWithURL:(NSURL *)url;
+ (BOOL)isSharedCookiesEffectiveWhenEnabled;

@end

NS_ASSUME_NONNULL_END
#endif
