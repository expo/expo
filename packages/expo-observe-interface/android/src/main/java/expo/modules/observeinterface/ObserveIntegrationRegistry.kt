package expo.modules.observeinterface

/** The part of expo-observe that runs the integrations. */
interface ObserveIntegrationHost {
  fun register(integration: ObserveIntegration)
}

/**
 * Collects the native integrations of libraries, so a library can register its integration without
 * a dependency on expo-observe. When expo-observe is installed, it sets itself as the host and runs
 * the integrations. Otherwise the integrations never start.
 */
class ObserveIntegrationRegistry internal constructor() {
  private val lock = Any()
  private val integrations = mutableListOf<ObserveIntegration>()
  private var host: ObserveIntegrationHost? = null

  /**
   * Registers an integration. Call it once per process, as early as possible, for example from an
   * `ApplicationLifecycleListener`, so the integration can start at launch. It can be called from
   * any thread.
   */
  fun register(integration: ObserveIntegration) {
    val host = synchronized(lock) {
      integrations.add(integration)
      host
    }
    // Outside the lock, because the host can set up the integration, and a setup can register
    // another integration.
    host?.register(integration)
  }

  /** Passes the integrations registered so far, and every later one, to [host]. Only expo-observe calls it. */
  fun setHost(host: ObserveIntegrationHost) {
    val integrations = synchronized(lock) {
      this.host = host
      integrations.toList()
    }
    for (integration in integrations) {
      host.register(integration)
    }
  }

  companion object {
    @JvmStatic
    val shared = ObserveIntegrationRegistry()
  }
}
