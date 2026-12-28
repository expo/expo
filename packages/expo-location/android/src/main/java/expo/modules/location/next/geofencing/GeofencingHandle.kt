package expo.modules.location.next.geofencing

import android.Manifest
import android.location.LocationManager
import expo.modules.interfaces.permissions.Permissions
import expo.modules.interfaces.taskManager.TaskConsumer
import expo.modules.interfaces.taskManager.TaskManagerInterface
import expo.modules.kotlin.sharedobjects.SharedObject
import expo.modules.location.next.LocationServicesDisabledException
import expo.modules.location.next.ensureBackgroundPermissions
import expo.modules.location.next.hasLocationServicesEnabled
import expo.modules.location.next.locationProviders.LocationProvider
import expo.modules.location.next.locationProviders.ProviderResult

private const val MAX_REQUEST_ID_LENGTH = 100
private const val MAX_REGIONS_PER_APP = 100

class GeofencingHandle(
  val taskName: String,
  val locationProvider: LocationProvider
) : SharedObject() {
  fun start(
    regions: List<GeofencingRegion>,
    locationManager: LocationManager,
    permissionsManager: Permissions,
    taskManager: TaskManagerInterface
  ) {
    validate(regions)
    if (!locationManager.hasLocationServicesEnabled()) {
      throw LocationServicesDisabledException()
    }
    permissionsManager.ensureBackgroundPermissions()
    if (!permissionsManager.hasGrantedPermissions(Manifest.permission.ACCESS_FINE_LOCATION)) {
      throw GeofencingPreciseLocationNotGranted()
    }

    val consumerClass = when (val result = registeredOrDefaultConsumerClass(taskManager)) {
      is ProviderResult.Available -> result.value
      else -> throw GeofencingUnsupported()
    }

    val optionsMap = regions.toTaskOptions()
    taskManager.registerTask(taskName, consumerClass, optionsMap)
  }

  fun stop(taskManager: TaskManagerInterface) {
    val registeredConsumerClass = locationProvider.getRegisteredGeofencingTaskConsumerClass(taskManager, taskName)
    if (registeredConsumerClass is ProviderResult.Available) {
      taskManager.unregisterTask(taskName, registeredConsumerClass.value)
    }
  }

  fun hasStarted(taskManager: TaskManagerInterface): Boolean {
    val registeredConsumerClass = locationProvider.getRegisteredGeofencingTaskConsumerClass(taskManager, taskName)
    return registeredConsumerClass is ProviderResult.Available
  }

  private fun registeredOrDefaultConsumerClass(taskManager: TaskManagerInterface): ProviderResult<Class<out TaskConsumer>> {
    val existing = locationProvider.getRegisteredGeofencingTaskConsumerClass(taskManager, taskName)
    if (existing is ProviderResult.Available) {
      return existing
    }
    return locationProvider.getGeofencingTaskConsumerClass()
  }

  private fun validate(regions: List<GeofencingRegion>) {
    // CLMonitor on iOS accepts only ASCII letters and digits in a monitor name.
    // Android has no such limit. The check keeps task names valid on both.
    val hasOnlyASCIIAlphanumerics = taskName.all { character ->
      character in 'a'..'z' || character in 'A'..'Z' || character in '0'..'9'
    }
    if (taskName.isEmpty() || !hasOnlyASCIIAlphanumerics) {
      throw GeofencingTaskNameInvalid(taskName)
    }

    if (regions.size > MAX_REGIONS_PER_APP) {
      throw GeofencingRegionLimitExceeded()
    }

    val identifiers = mutableSetOf<String>()
    for (region in regions) {
      val requestIdLength = region.requestId(taskName).length
      if (!region.isValid() || requestIdLength > MAX_REQUEST_ID_LENGTH || !identifiers.add(region.identifier)) {
        throw GeofencingRegionInvalid(region.identifier)
      }
    }
  }
}
