// Copyright 2015-present 650 Industries. All rights reserved.

@import UIKit;

#import <ExpoModulesCore/EXDefines.h>

#import "EXAbstractLoader.h"
#import "EXAppLoadingCancelView.h"
#import "EXAppViewController.h"
#import "EXKernel.h"
#import "EXKernelAppRecord.h"
#import "EXKernelAppRegistry.h"
#import "EXRootViewController.h"
#import "EXUtil.h"

#import "Expo_Go-Swift.h"

#import <React/RCTBridge+Private.h>
#if TARGET_OS_MACCATALYST
#import <React/RCTUtils.h>
#endif

@import ExpoScreenOrientation;

NSString * const kEXHomeDisableNuxDefaultsKey = @"EXKernelDisableNuxDefaultsKey";
NSString * const kEXHomeIsNuxFinishedDefaultsKey = @"EXHomeIsNuxFinishedDefaultsKey";
NS_ASSUME_NONNULL_BEGIN

@interface EXRootViewController () <EXAppBrowserController, EXAppLoadingCancelViewDelegate>

@property (nonatomic, assign) BOOL isAnimatingAppTransition;
@property (nonatomic, weak) UIViewController *transitioningToViewController;
@property (nonatomic, strong) HomeViewController *homeViewController;
@property (nonatomic, strong) NSURL *pendingInitialHomeURL;
@property (nonatomic, strong, nullable) EXAppLoadingCancelView *appLoadingOverlay;
@property (nonatomic, assign) BOOL isPendingDelayedDismiss;

@end

@implementation EXRootViewController

- (instancetype)init
{
  if (self = [super init]) {
    [EXKernel sharedInstance].browserController = self;
    [self _maybeResetNuxState];
  }
  return self;
}

- (BOOL)canBecomeFirstResponder
{
  return YES;
}

- (void)viewDidAppear:(BOOL)animated
{
  [super viewDidAppear:animated];
  [self becomeFirstResponder];

  // Attach three-finger long press gesture recognizer for dev menu
  if (self.view.window) {
    [[DevMenuManager shared] attachGestureRecognizerToWindow:self.view.window];
  }
  [self _updateWindowTitle];
}

- (void)viewWillDisappear:(BOOL)animated
{
  [super viewWillDisappear:animated];
  [self resignFirstResponder];
}

- (void)motionEnded:(UIEventSubtype)motion withEvent:(UIEvent * _Nullable)event
{
  [super motionEnded:motion withEvent:event];
  if (motion == UIEventSubtypeMotionShake && [DevMenuManager.shared getMotionGestureEnabled]) {
    [DevMenuManager.shared toggleMenu];
  }
}

#pragma mark - Screen Orientation

- (BOOL)shouldAutorotate
{
  return YES;
}

/**
 * supportedInterfaceOrienation has to defined by the currently visible app (to support multiple apps with different settings),
 * but according to the iOS docs 'Typically, the system calls this method only on the root view controller of the window',
 * so we need to query the kernel about currently visible app and it's view controller settings
 */
- (UIInterfaceOrientationMask)supportedInterfaceOrientations
{
  // During app transition we want to return the orientation of the screen that will be shown. This makes sure
  // that the rotation animation starts as the new view controller is being shown.
  if (_isAnimatingAppTransition && _transitioningToViewController != nil) {
    return [_transitioningToViewController supportedInterfaceOrientations];
  }

  const UIInterfaceOrientationMask visibleAppSupportedInterfaceOrientations =
    [EXKernel sharedInstance]
      .visibleApp
      .viewController
      .supportedInterfaceOrientations;

  return visibleAppSupportedInterfaceOrientations;
}

#pragma mark - EXViewController

- (void)createRootAppAndMakeVisible
{
  _homeViewController = [[HomeViewController alloc] init];
  if (_pendingInitialHomeURL) {
    _homeViewController.initialURL = _pendingInitialHomeURL;
  }
  [self _showHomeViewController];
}

#pragma mark - Initial URL

- (void)setInitialHomeURL:(NSURL *)url
{
  _pendingInitialHomeURL = url;
  if (_homeViewController != nil) {
    _homeViewController.initialURL = url;
  }
}

#pragma mark - EXAppBrowserController

- (void)moveAppToVisible:(EXKernelAppRecord *)appRecord
{
  [self foregroundApp:appRecord];
}

- (void)foregroundApp:(EXKernelAppRecord *)appRecord
{
  [self _foregroundAppRecord:appRecord];
}

- (void)moveHomeToVisible
{
  [DevMenuManager.shared hideMenu];
  [self _removeAppLoadingOverlay];  // Always dismiss immediately when going home
  _homeViewController.initialURL = nil;
  [self _showHomeViewController];
}

- (BOOL)_isHomeVisible {
  return _homeViewController != nil && self.contentViewController == _homeViewController;
}

// this is different from Util.reload()
// because it can work even on an errored app record (e.g. with no manifest, or with no running bridge).
- (void)reloadVisibleApp
{
  if ([self _isHomeVisible]) {
    return;
  }

  [DevMenuManager.shared closeMenuWithCompletion:nil];

  EXKernelAppRecord *visibleApp = [EXKernel sharedInstance].visibleApp;
  NSURL *urlToRefresh = visibleApp.appLoader.manifestUrl;

  // Unregister visible app record so all modules get destroyed.
  [[[EXKernel sharedInstance] appRegistry] unregisterAppWithRecord:visibleApp];

  // Create new app record.
  [[EXKernel sharedInstance] createNewAppWithUrl:urlToRefresh initialProps:nil];
}

- (void)addHistoryItemWithUrl:(NSURL *)manifestUrl manifest:(EXManifestsManifest *)manifest
{
  if (!manifestUrl || !manifest) {
    return;
  }

  // Skip snack/playground URLs - they use ephemeral channels that won't work when reopened from history
  NSURLComponents *components = [NSURLComponents componentsWithURL:manifestUrl resolvingAgainstBaseURL:NO];
  for (NSURLQueryItem *item in components.queryItems) {
    if ([item.name isEqualToString:@"snack"] || [item.name isEqualToString:@"snack-channel"]) {
      return;
    }
  }

  NSString *appName = nil;
  NSString *iconUrl = nil;

  if ([manifest.rawManifestJSON[@"extra"] isKindOfClass:[NSDictionary class]]) {
    NSDictionary *extra = manifest.rawManifestJSON[@"extra"];
    if ([extra[@"expoClient"] isKindOfClass:[NSDictionary class]]) {
      NSDictionary *expoClient = extra[@"expoClient"];
      appName = expoClient[@"name"];
      iconUrl = expoClient[@"iconUrl"];
      if (!iconUrl && [expoClient[@"icon"] isKindOfClass:[NSString class]]) {
        iconUrl = expoClient[@"icon"];
      }
    }
  }

  if (!appName && manifest.rawManifestJSON[@"name"]) {
    appName = manifest.rawManifestJSON[@"name"];
  }

  if (!iconUrl && manifest.rawManifestJSON[@"iconUrl"]) {
    iconUrl = manifest.rawManifestJSON[@"iconUrl"];
  }
  if (!iconUrl && manifest.rawManifestJSON[@"icon"]) {
    iconUrl = manifest.rawManifestJSON[@"icon"];
  }
  if (!iconUrl && [manifest.rawManifestJSON[@"ios"] isKindOfClass:[NSDictionary class]]) {
    NSDictionary *iosConfig = manifest.rawManifestJSON[@"ios"];
    if (iosConfig[@"iconUrl"]) {
      iconUrl = iosConfig[@"iconUrl"];
    } else if (iosConfig[@"icon"]) {
      iconUrl = iosConfig[@"icon"];
    }
  }

  if (!appName) {
    appName = manifestUrl.absoluteString;
  }

  if (iconUrl && [iconUrl length] > 0) {
    NSURL *resolved = [NSURL URLWithString:iconUrl];
    if (resolved == nil || resolved.scheme == nil) {
      resolved = [NSURL URLWithString:iconUrl relativeToURL:manifestUrl];
    }
    iconUrl = resolved.absoluteString;
  }
  
  [[ExpoGoHomeBridge shared] addHistoryItemWithUrl:manifestUrl.absoluteString
                                              name:appName
                                           iconUrl:iconUrl];
}

- (void)setIsNuxFinished:(BOOL)isFinished
{
  [[NSUserDefaults standardUserDefaults] setBool:isFinished forKey:kEXHomeIsNuxFinishedDefaultsKey];
  [[NSUserDefaults standardUserDefaults] synchronize];
}

- (BOOL)isNuxFinished
{
  return [[NSUserDefaults standardUserDefaults] boolForKey:kEXHomeIsNuxFinishedDefaultsKey];
}

- (void)appDidFinishLoadingSuccessfully:(EXKernelAppRecord *)appRecord
{
  // Re-apply the default orientation after the app has been loaded (eq. after a reload)
  [self _applySupportedInterfaceOrientations];
#if TARGET_OS_MACCATALYST
  // The title bar of the Mac window shows that the project runs.
  [self _updateWindowTitle];
#endif
}

- (void)appDidLoadManifest:(EXKernelAppRecord *)appRecord
{
  [self _updateWindowTitle];
}

- (void)appDidShowError:(EXKernelAppRecord *)appRecord
{
  [self _updateWindowTitle];
}

- (void)showAppLoadingOverlayWithStatusText:(nullable NSString *)statusText
{
  [self showAppLoadingOverlayWithStatusText:statusText iconImage:nil dismissDelay:0 fixedDismissDelay:0];
}

- (void)showAppLoadingOverlayWithStatusText:(nullable NSString *)statusText iconImage:(nullable UIImage *)iconImage dismissDelay:(NSTimeInterval)minimumDisplayDuration fixedDismissDelay:(NSTimeInterval)fixedDismissDelay
{
  if (_appLoadingOverlay) {
    // Already visible or animating in - just make sure it stays visible
    [_appLoadingOverlay.layer removeAllAnimations];
    _appLoadingOverlay.alpha = 1.0;
    if (statusText) {
      _appLoadingOverlay.statusText = statusText;
    }
    if (iconImage) {
      _appLoadingOverlay.iconImage = iconImage;
    }
    if (minimumDisplayDuration > 0) {
      _appLoadingOverlay.minimumDisplayDuration = minimumDisplayDuration;
    }
    if (fixedDismissDelay > 0) {
      _appLoadingOverlay.fixedDismissDelay = fixedDismissDelay;
    }
    return;
  }

  _appLoadingOverlay = [[EXAppLoadingCancelView alloc] init];
  _appLoadingOverlay.delegate = self;
  _appLoadingOverlay.frame = self.view.bounds;
#if TARGET_OS_MACCATALYST
  // The window changes from the size of the preview to the size of the device while the overlay shows.
  _appLoadingOverlay.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
#endif
  _appLoadingOverlay.backgroundColor = [UIColor whiteColor];
  _appLoadingOverlay.shownAt = CFAbsoluteTimeGetCurrent();
  _appLoadingOverlay.minimumDisplayDuration = minimumDisplayDuration;
  _appLoadingOverlay.fixedDismissDelay = fixedDismissDelay;
  if (statusText) {
    _appLoadingOverlay.statusText = statusText;
  }
  if (iconImage) {
    _appLoadingOverlay.iconImage = iconImage;
  }
  [self.view addSubview:_appLoadingOverlay];
  [self.view bringSubviewToFront:_appLoadingOverlay];
}

- (void)hideAppLoadingOverlay
{
  if (!_appLoadingOverlay || _isPendingDelayedDismiss) {
    return;
  }

  // Calculate how long to wait before dismissing
  NSTimeInterval delay = _appLoadingOverlay.fixedDismissDelay;  // always added
  if (delay <= 0) {
    // Use minimum display duration: only wait if we haven't been visible long enough
    NSTimeInterval minDuration = _appLoadingOverlay.minimumDisplayDuration;
    if (minDuration > 0) {
      NSTimeInterval elapsed = CFAbsoluteTimeGetCurrent() - _appLoadingOverlay.shownAt;
      delay = MAX(0, minDuration - elapsed);
    }
  }

  if (delay > 0) {
    _isPendingDelayedDismiss = YES;
    __weak typeof(self) weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(delay * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      weakSelf.isPendingDelayedDismiss = NO;
      [weakSelf _removeAppLoadingOverlay];
    });
  } else {
    [self _removeAppLoadingOverlay];
  }
}

- (void)_removeAppLoadingOverlay
{
  _isPendingDelayedDismiss = NO;
  if (_appLoadingOverlay) {
    [_appLoadingOverlay.layer removeAllAnimations];
    [_appLoadingOverlay removeFromSuperview];
    _appLoadingOverlay = nil;
  }
}

#pragma mark - EXAppLoadingCancelViewDelegate

- (void)appLoadingCancelViewDidCancel:(EXAppLoadingCancelView *)view
{
  [self hideAppLoadingOverlay];
  // Cancel any pending app load by going back to home
  [self moveHomeToVisible];
}

#pragma mark - internal

- (void)_foregroundAppRecord:(EXKernelAppRecord *)appRecord
{
  [self _transitionToViewController:appRecord.viewController appRecord:appRecord];
}

- (void)_showHomeViewController
{
  [self _transitionToViewController:_homeViewController appRecord:nil];
}

- (void)_transitionToViewController:(UIViewController *)viewControllerToShow
                          appRecord:(nullable EXKernelAppRecord *)appRecord
{
  if (_isAnimatingAppTransition || viewControllerToShow == self.contentViewController) {
    return;
  }

  BOOL isShowingApp = appRecord != nil;
  if (isShowingApp) {
    _transitioningToViewController = viewControllerToShow;
  }

  _isAnimatingAppTransition = YES;

  UIViewController *viewControllerToHide = self.contentViewController;
  BOOL isHidingHome = (viewControllerToHide == _homeViewController);

#if TARGET_OS_MACCATALYST
  if (!isShowingApp) {
    // The window takes the size of the preview for Home. A project keeps running behind Home at the
    // size of its device, so its view leaves the window before the window changes its size.
    [self _detachChildViewController:viewControllerToHide isHidingHome:isHidingHome];
    self.contentViewController = nil;
    viewControllerToHide = nil;
  }
  [EXMacWindowController.shared setProjectInFront:isShowingApp];
#endif

  [self _insertChildViewController:viewControllerToShow];
  [self _applySupportedInterfaceOrientations];

  EX_WEAKIFY(self)
  void (^finalizeTransition)(void) = ^{
    EX_ENSURE_STRONGIFY(self)
    [self _detachChildViewController:viewControllerToHide isHidingHome:isHidingHome];
    [self _completeTransitionToViewController:viewControllerToShow appRecord:appRecord];
  };

  [self _animateTransitionFromViewController:viewControllerToHide
                            toViewController:viewControllerToShow
                                  completion:finalizeTransition];
}

- (void)_insertChildViewController:(UIViewController *)viewController
{
  if (!viewController) {
    return;
  }
#if TARGET_OS_MACCATALYST
  // A new view has the size of the display until the next layout, which comes after the transition.
  // The project's window is smaller than the Mac window, so that view would cover the panes.
  viewController.view.frame = self.view.bounds;
#endif
  [self.view addSubview:viewController.view];
  [self addChildViewController:viewController];
  // Keep loading overlay on top of child view controllers
  if (_appLoadingOverlay) {
    [self.view bringSubviewToFront:_appLoadingOverlay];
  }
}

- (void)_detachChildViewController:(UIViewController *)viewController isHidingHome:(BOOL)isHidingHome
{
  if (!viewController) {
    return;
  }

  if (!isHidingHome && [viewController isKindOfClass:[EXAppViewController class]]) {
    EXAppViewController *appVC = (EXAppViewController *)viewController;
    [appVC backgroundControllers];
    [appVC dismissViewControllerAnimated:NO completion:nil];
  }

  [viewController willMoveToParentViewController:nil];
  [viewController removeFromParentViewController];
  [viewController.view removeFromSuperview];
}

- (void)_completeTransitionToViewController:(UIViewController *)viewController
                                  appRecord:(nullable EXKernelAppRecord *)appRecord
{
  BOOL isShowingApp = appRecord != nil;

  if (viewController) {
    [viewController didMoveToParentViewController:self];
    self.contentViewController = viewController;

    if (isShowingApp && appRecord.appManager.reactHost) {
      [[DevMenuManager shared] notifyManifestChanged];
    }
#if TARGET_OS_MACCATALYST
    // A project that comes back from behind Home shows again what it presented when it left.
    if (isShowingApp && [viewController isKindOfClass:[EXAppViewController class]]) {
      [(EXAppViewController *)viewController foregroundControllers];
    }
#endif
  }

  if (isShowingApp) {
    [self.view setNeedsLayout];
    // Loading overlay is hidden by EXAppViewController when manifest loads
  }

  _isAnimatingAppTransition = NO;
  _transitioningToViewController = nil;

  if (self.delegate) {
    [self.delegate viewController:self didNavigateAppToVisible:appRecord];
  }

  [self _applySupportedInterfaceOrientations];
  [self _updateWindowTitle];
}

- (void)_animateTransitionFromViewController:(UIViewController *)fromViewController
                            toViewController:(UIViewController *)toViewController
                                  completion:(void (^)(void))completion
{
  BOOL shouldAnimate = fromViewController != nil && toViewController != nil;
  if (!shouldAnimate) {
    completion();
    return;
  }

  // Skip fade animation when leaving home (going to an app) to avoid flicker
  // from loading state resetting while still visible
  BOOL isLeavingHome = fromViewController == _homeViewController;
  if (isLeavingHome) {
    toViewController.view.alpha = 1.0f;
    completion();
    return;
  }

  fromViewController.view.alpha = 1.0f;
  toViewController.view.alpha = 0.0f;

  [UIView animateWithDuration:0.3f animations:^{
    fromViewController.view.alpha = 0.5f;
    toViewController.view.alpha = 1.0f;
  } completion:^(BOOL finished) {
    completion();
  }];
}

- (void)_maybeResetNuxState
{
  // used by appetize: optionally disable nux
  BOOL disableNuxDefaultsValue = [[NSUserDefaults standardUserDefaults] boolForKey:kEXHomeDisableNuxDefaultsKey];
  if (disableNuxDefaultsValue) {
    [self setIsNuxFinished:YES];
    [[NSUserDefaults standardUserDefaults] removeObjectForKey:kEXHomeDisableNuxDefaultsKey];
  }
}

#if TARGET_OS_MACCATALYST
- (void)viewSafeAreaInsetsDidChange
{
  [super viewSafeAreaInsetsDidChange];
  [EXMacWindowController.shared projectSafeAreaDidChange];
}
#endif

- (void)_updateWindowTitle
{
#if TARGET_OS_MACCATALYST
  RCTExecuteOnMainQueue(^{
    NSString *projectName = [[EXKernel sharedInstance].visibleApp.appLoader.manifest name];
    self.view.window.windowScene.title = projectName.length ? projectName : @"Expo Go";
    [EXMacWindowController.shared setProjectName:projectName.length ? projectName : nil];
    [EXMacWindowController.shared projectStatusDidChange];
  });
#endif
}

- (void)_applySupportedInterfaceOrientations
{
  if (@available(iOS 16, *)) {
    [self setNeedsUpdateOfSupportedInterfaceOrientations];
  } else {
    // On iOS < 16 we need to try to rotate to the desired orientation, which also
    // makes the view controller to update the supported orientations
    UIInterfaceOrientationMask orientationMask = [self supportedInterfaceOrientations];
    [ScreenOrientationRegistry.shared enforceDesiredDeviceOrientationWithOrientationMask:orientationMask];
  }
}

@end

NS_ASSUME_NONNULL_END
