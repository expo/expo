import Foundation
import Testing
import UIKit

@testable import ExpoImage

private func square(_ points: CGFloat) -> CGRect {
  return CGRect(x: 0, y: 0, width: points, height: points)
}

@MainActor
@Suite("ImageView clipping mask")
struct ImageViewMaskTests {
  @Test
  func `removes the mask added by React Native when corners are not rounded`() {
    let view = ImageView()
    view.bounds = square(100)

    let mask = CAShapeLayer()
    view.sdImageView.layer.mask = mask

    #expect(view.sdImageView.layer.mask == nil)
  }

  @Test
  func `keeps the mask when the view has rounded corners`() {
    let view = ImageView()
    view.bounds = square(100)
    view.layer.cornerRadius = 8

    let mask = CAShapeLayer()
    view.sdImageView.layer.mask = mask

    #expect(view.sdImageView.layer.mask === mask)
  }


  @Test
  func `keeps the mask when the enclosing container has rounded corners`() {
    let view = ImageView()
    let container = UIView()
    container.layer.cornerRadius = 8
    container.addSubview(view.sdImageView)

    let mask = CAShapeLayer()
    view.sdImageView.layer.mask = mask

    #expect(view.sdImageView.layer.mask === mask)
  }

  @Test
  func `removes a retained mask when a bounds change sees no rounded corners`() {
    let view = ImageView()
    view.bounds = square(100)
    view.layer.cornerRadius = 8

    let mask = CAShapeLayer()
    view.sdImageView.layer.mask = mask
    #expect(view.sdImageView.layer.mask === mask)

    view.layer.cornerRadius = 0
    view.bounds = square(120)

    #expect(view.sdImageView.layer.mask == nil)
  }
}
