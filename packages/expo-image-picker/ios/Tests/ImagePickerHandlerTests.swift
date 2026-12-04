// Copyright 2022-present 650 Industries. All rights reserved.

import PhotosUI
import Testing
import UIKit

@testable import ExpoImagePicker

/**
 `PHPickerResult` has no public initializer, so these tests can't drive `ImagePickerHandler` into
 its "a load is pending" state the way the app does (by calling `picker(_:didFinishPicking:)` with
 a real, non-empty selection). Instead they seed `cancelPendingLoad` directly — it's `internal`
 for exactly this reason — and exercise the routing logic in the delegate methods that read it.
 */
private final class OnMediaPickingResultHandlerSpy: OnMediaPickingResultHandler {
  private(set) var didCancelPickingCallCount = 0
  private(set) var didPickMediaCallCount = 0
  private(set) var didPickMultipleMediaCallCount = 0

  func didPickMultipleMedia(selection: [PHPickerResult], dismissPicker: @escaping (@escaping () -> Void) -> Void) -> () -> Void {
    didPickMultipleMediaCallCount += 1
    return {}
  }

  func didPickMedia(mediaInfo: MediaInfo) {
    didPickMediaCallCount += 1
  }

  func didCancelPicking() {
    didCancelPickingCallCount += 1
  }
}

// `PHPickerViewController`/`UIViewController` must be touched on the main thread; Swift Testing
// otherwise runs these concurrently on background threads, which crashes inside PhotosUI's own
// internals (not just a Main Thread Checker warning).
@Suite("ImagePickerHandler")
@MainActor
struct ImagePickerHandlerTests {
  // MARK: - picker(_:didFinishPicking:) with an empty (canceled) selection

  @Test
  func `tapping Cancel before any load is pending reports a normal cancellation`() {
    let spy = OnMediaPickingResultHandlerSpy()
    let handler = ImagePickerHandler(onMediaPickingResultHandler: spy, hideStatusBarWhenPresented: false)
    let picker = PHPickerViewController(configuration: PHPickerConfiguration())

    handler.picker(picker, didFinishPicking: [])

    #expect(spy.didCancelPickingCallCount == 1)
  }

  @Test
  func `tapping Cancel while a load is pending aborts the load instead of reporting a normal cancellation`() {
    let spy = OnMediaPickingResultHandlerSpy()
    let handler = ImagePickerHandler(onMediaPickingResultHandler: spy, hideStatusBarWhenPresented: false)
    let picker = PHPickerViewController(configuration: PHPickerConfiguration())

    var abortedLoad = false
    handler.cancelPendingLoad = { abortedLoad = true }

    handler.picker(picker, didFinishPicking: [])

    #expect(abortedLoad == true)
    #expect(spy.didCancelPickingCallCount == 0)
  }

  @Test
  func `the pending-load cancel action is consumed and not invoked a second time`() {
    let spy = OnMediaPickingResultHandlerSpy()
    let handler = ImagePickerHandler(onMediaPickingResultHandler: spy, hideStatusBarWhenPresented: false)
    let picker = PHPickerViewController(configuration: PHPickerConfiguration())

    var abortCount = 0
    handler.cancelPendingLoad = { abortCount += 1 }

    handler.picker(picker, didFinishPicking: [])
    handler.picker(picker, didFinishPicking: [])

    #expect(abortCount == 1)
    #expect(spy.didCancelPickingCallCount == 1)
  }

  // MARK: - presentationControllerDidDismiss

  @Test
  func `an interactive dismissal before any load is pending reports a normal cancellation`() {
    let spy = OnMediaPickingResultHandlerSpy()
    let handler = ImagePickerHandler(onMediaPickingResultHandler: spy, hideStatusBarWhenPresented: false)
    let presentationController = UIPresentationController(
      presentedViewController: UIViewController(), presenting: UIViewController())

    handler.presentationControllerDidDismiss(presentationController)

    #expect(spy.didCancelPickingCallCount == 1)
  }

  @Test
  func `an interactive dismissal while a load is pending aborts the load instead of reporting a normal cancellation`() {
    let spy = OnMediaPickingResultHandlerSpy()
    let handler = ImagePickerHandler(onMediaPickingResultHandler: spy, hideStatusBarWhenPresented: false)
    let presentationController = UIPresentationController(
      presentedViewController: UIViewController(), presenting: UIViewController())

    var abortedLoad = false
    handler.cancelPendingLoad = { abortedLoad = true }

    handler.presentationControllerDidDismiss(presentationController)

    #expect(abortedLoad == true)
    #expect(spy.didCancelPickingCallCount == 0)
  }
}
