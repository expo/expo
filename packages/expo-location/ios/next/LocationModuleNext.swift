import CoreLocation
import ExpoModulesCore

public final class LocationModuleNext: Module {
  private lazy var permissions = LocationPermissionsDelegate(appContext: appContext)
  private lazy var accessGuard = LocationAccessGuard(appContext: appContext)

  private lazy var geocoder: any GeocoderNext = {
    if #available(iOS 26.0, *) {
      return MapKitGeocoder()
    }
    return CompatibilityGeocoder()
  }()

  public func definition() -> ModuleDefinition {
    Name("LocationModuleNext")

    OnCreate {
      permissions.registerRequesters()
    }

    AsyncFunction("getForegroundPermissions") { (promise: Promise) in
      try permissions.getForegroundPermissions(promise)
    }

    AsyncFunction("requestForegroundPermissions") { (options: PermissionsRequestOptions?, promise: Promise) in
      try permissions.requestForegroundPermissions(options: options ?? PermissionsRequestOptions(), promise)
    }

    AsyncFunction("getBackgroundPermissions") { (promise: Promise) in
      try permissions.getBackgroundPermissions(promise)
    }

    AsyncFunction("requestBackgroundPermissions") { (options: PermissionsRequestOptions?, promise: Promise) in
      try permissions.requestBackgroundPermissions(options: options ?? PermissionsRequestOptions(), promise)
    }

    Function("hasLocationServicesEnabled") { () -> Bool in
      CLLocationManager.locationServicesEnabled()
    }

    AsyncFunction("getPosition") { (options: GetPositionOptions?) -> Position? in
      guard CLLocationManager.locationServicesEnabled() else {
        throw LocationServicesDisabledGlobally()
      }
      try accessGuard.checkPermissions(.foreground)

      let location = try await PositionRequester().get(options: options ?? GetPositionOptions())
      return location?.toPosition()
    }

    AsyncFunction("geocode") { (address: String, options: GeocodeOptions?) -> [Address] in
      try await geocoder.geocode(address, options: options ?? GeocodeOptions())
    }

    AsyncFunction("reverseGeocode") { (coordinates: Coordinates, options: ReverseGeocodeOptions?) -> [Address] in
      try await geocoder.reverseGeocode(coordinates, options: options ?? ReverseGeocodeOptions())
    }

    Function("watchPosition") { (profile: Profile?) -> PositionWatcher in
      guard CLLocationManager.locationServicesEnabled() else {
        throw LocationServicesDisabledGlobally()
      }
      try accessGuard.checkPermissions(.foreground)

      let watcher = PositionWatcher(profile: profile ?? .default)
      watcher.start()
      return watcher
    }

    Class("PositionWatchHandle", PositionWatcher.self) {
      Function("pause") { (watcher: PositionWatcher) in
        watcher.pause()
      }

      Function("resume") { (watcher: PositionWatcher) -> Bool in
        watcher.resume()
      }

      Function("withProfile") { (watcher: PositionWatcher, profile: Profile) -> PositionWatcher in
        watcher.withProfile(profile)
        return watcher
      }

      Function("withInterval") { (watcher: PositionWatcher, intervalSeconds: Double) throws -> PositionWatcher in
        try watcher.withInterval(intervalSeconds)
        return watcher
      }

      Function("restart") { (watcher: PositionWatcher) -> Bool in
        watcher.restart()
      }

      Function("status") { (watcher: PositionWatcher) -> PositionWatchStatus in
        watcher.status()
      }
    }

    Function("watchHeading") { (options: HeadingWatchOptions?) throws -> HeadingWatchHandle in
      guard CLLocationManager.headingAvailable() else {
        throw HeadingUnavailable()
      }

      let options = options ?? HeadingWatchOptions()
      let source = HeadingUpdatesSource()
      let watcher = try HeadingWatchHandle(filter: options.filter, trueHeading: options.trueHeading, source: source)
      watcher.start()
      return watcher
    }

    Class(HeadingWatchHandle.self) {
      Function("pause") { (watcher: HeadingWatchHandle) in
        watcher.pause()
      }

      Function("resume") { (watcher: HeadingWatchHandle) -> Bool in
        watcher.resume()
      }

      Function("withFilter") { (watcher: HeadingWatchHandle, degrees: Double) throws -> HeadingWatchHandle in
        try watcher.withFilter(degrees)
        return watcher
      }

      Function("withTrueHeading") { (watcher: HeadingWatchHandle, enabled: Bool) -> HeadingWatchHandle in
        watcher.withTrueHeading(enabled)
        return watcher
      }

      Function("restart") { (watcher: HeadingWatchHandle) -> Bool in
        watcher.restart()
      }

      Function("status") { (watcher: HeadingWatchHandle) -> HeadingWatchStatus in
        watcher.status()
      }
    }

    OnAppEntersForeground {
      PositionWatcher.isAppInForeground = true
    }

    OnAppEntersBackground {
      PositionWatcher.isAppInForeground = false
    }

    Class(LocationUpdatesHandle.self) {
      Constructor { (taskName: String) -> LocationUpdatesHandle in
        LocationUpdatesHandle(taskName: taskName, accessGuard: accessGuard)
      }

      Function("withProfile") { (handle: LocationUpdatesHandle, profile: Profile) in
        handle.withProfile(profile)
      }

      AsyncFunction("start") { (handle: LocationUpdatesHandle) in
        try handle.start()
      }

      AsyncFunction("stop") { (handle: LocationUpdatesHandle) in
        try handle.stop()
      }

      AsyncFunction("hasStarted") { (handle: LocationUpdatesHandle) -> Bool in
        try handle.hasStarted()
      }
    }

    View(LocationButtonView.self) {
      ViewName("LocationButton")

      Events("onPermissionResult", "onError")

      Prop("text") { (view: LocationButtonView, text: LocationButtonText?) in
        view.text = text
      }

      Prop("backgroundColor") { (view: LocationButtonView, color: UIColor?) in
        view.buttonBackgroundColor = color
      }

      Prop("tintColor") { (view: LocationButtonView, color: UIColor?) in
        view.buttonTintColor = color
      }

      Prop("cornerRadius") { (view: LocationButtonView, radius: Double?) in
        view.cornerRadius = radius
      }

      OnViewDidUpdateProps { (view: LocationButtonView) in
        view.applyProps()
      }
    }

    Class(GeofencingHandle.self) {
      Constructor { (taskName: String) -> GeofencingHandle in
        try GeofencingHandle(taskName: taskName, accessGuard: accessGuard)
      }

      AsyncFunction("start") { (handle: GeofencingHandle, regions: [GeofencingRegion]) in
        try handle.start(regions: regions)
      }

      AsyncFunction("stop") { (handle: GeofencingHandle) in
        try handle.stop()
      }

      AsyncFunction("hasStarted") { (handle: GeofencingHandle) -> Bool in
        try handle.hasStarted()
      }
    }
  }
}
