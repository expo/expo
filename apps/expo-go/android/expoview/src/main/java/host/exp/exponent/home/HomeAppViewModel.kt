package host.exp.exponent.home

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Build
import android.widget.Toast
import androidx.activity.result.ActivityResultLauncher
import androidx.core.content.edit
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.CreationExtras
import com.apollographql.apollo.api.ApolloResponse
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.play.core.review.ReviewManagerFactory
import com.google.gson.Gson
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import host.exp.exponent.analytics.EXL
import host.exp.exponent.apollo.CursorPaginator
import host.exp.exponent.apollo.Paginator
import host.exp.exponent.experience.DevMenuSharedPreferencesAdapter
import host.exp.exponent.graphql.BranchDetailsQuery
import host.exp.exponent.graphql.BranchesForProjectQuery
import host.exp.exponent.graphql.Home_AccountAppsQuery
import host.exp.exponent.graphql.Home_AccountSnacksQuery
import host.exp.exponent.graphql.Home_CurrentUserActorQuery
import host.exp.exponent.graphql.ProjectsQuery
import host.exp.exponent.graphql.fragment.CurrentUserActorData
import host.exp.exponent.home.auth.AuthRequestType
import host.exp.exponent.kernel.ExpoViewKernel
import host.exp.exponent.network.LocalNetworkPermission
import host.exp.exponent.nsd.NsdDiscovery
import host.exp.exponent.nsd.NsdPreferences
import host.exp.exponent.nsd.PackagerInfo
import host.exp.exponent.services.ApolloClientService
import host.exp.exponent.services.ExponentHistoryService
import host.exp.exponent.services.RESTApiClient
import host.exp.exponent.services.RestoreCredentialService
import host.exp.exponent.services.SessionRepository
import host.exp.exponent.services.SessionsState
import host.exp.exponent.services.StoredSession
import host.exp.exponent.services.isRevokedSession
import host.exp.exponent.services.toSessionProfile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.ExperimentalForInheritanceCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onCompletion
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import okhttp3.OkHttpClient
import java.util.Date
import java.util.concurrent.TimeUnit
import kotlin.reflect.typeOf

enum class DevSessionPlatform {
  Native,
  Web
}

enum class DevSessionSource {
  Desktop,
  Snack
}

data class DevSession(
  val description: String,
  val url: String,
  val source: DevSessionSource?,
  val hostname: String? = null,
  val config: Map<String, Any>? = null,
  val platform: DevSessionPlatform? = null,
  val iconUrl: String? = null
)

data class DevSessionResponse(
  val data: List<DevSession>
)

private const val USER_REVIEW_INFO_PREFS_KEY = "userReviewInfo"

data class UserReviewState(
  val shouldShow: Boolean = false
)

private data class UserReviewInfo(
  val askedForNativeReviewDate: Long? = null,
  val lastDismissDate: Long? = null,
  val showFeedbackFormDate: Long? = null,
  val appOpenedCounter: Int = 0
)

data class FeedbackState(
  val isSubmitting: Boolean = false,
  val isSubmitted: Boolean = false,
  val error: String? = null
)

@Serializable
data class FeedbackBody(
  val feedback: String,
  val email: String?,
  val metadata: Map<String, String?>
)

class HomeAppViewModelFactory(
  private val exponentHistoryService: ExponentHistoryService,
  private val expoViewKernel: ExpoViewKernel,
  private val homeActivityEvents: MutableSharedFlow<HomeActivityEvent>,
  private val authLauncher: ActivityResultLauncher<AuthRequestType>
) : ViewModelProvider.Factory {
  @Suppress("UNCHECKED_CAST")
  override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
    if (modelClass.isAssignableFrom(HomeAppViewModel::class.java)) {
      val application =
        checkNotNull(extras[ViewModelProvider.AndroidViewModelFactory.APPLICATION_KEY])
      return HomeAppViewModel(
        application,
        exponentHistoryService,
        expoViewKernel,
        homeActivityEvents,
        authLauncher
      ) as T
    }
    throw IllegalArgumentException("Unknown ViewModel class")
  }
}

class HomeAppViewModel(
  application: Application,
  private val exponentHistoryService: ExponentHistoryService,
  expoViewKernel: ExpoViewKernel,
  homeActivityEvents: MutableSharedFlow<HomeActivityEvent>,
  private val authLauncher: ActivityResultLauncher<AuthRequestType>
) : AndroidViewModel(application) {
  val userReviewState = MutableStateFlow(UserReviewState())

  private val userReviewPrefs = application.getSharedPreferences(
    USER_REVIEW_INFO_PREFS_KEY,
    Context.MODE_PRIVATE
  )

  val devMenuPreferencesAdapter = DevMenuSharedPreferencesAdapter(
    application,
    exponentHistoryService.exponentSharedPreferences
  )

  private val gson = Gson()

  private var lastCrashDate: Long? = null

  private val client = OkHttpClient
    .Builder()
    .connectTimeout(10, TimeUnit.SECONDS)
    .readTimeout(10, TimeUnit.SECONDS)
    .writeTimeout(10, TimeUnit.SECONDS)
    .build()

  val recents = exponentHistoryService.history
  val sessionRepository = SessionRepository(context = application)

  val expoVersion = expoViewKernel.versionName

  val isDevice = !(
    (Build.BRAND.startsWith("generic") && Build.DEVICE.startsWith("generic")) ||
      Build.FINGERPRINT.startsWith("generic") ||
      Build.FINGERPRINT.startsWith("unknown") ||
      Build.HARDWARE.contains("goldfish") ||
      Build.HARDWARE.contains("ranchu") ||
      Build.MODEL.contains("google_sdk") ||
      Build.MODEL.contains("Emulator") ||
      Build.MODEL.contains("Android SDK built for x86") ||
      Build.MANUFACTURER.contains("Genymotion") ||
      Build.PRODUCT.contains("sdk_google") ||
      Build.PRODUCT.contains("google_sdk") ||
      Build.PRODUCT.contains("sdk") ||
      Build.PRODUCT.contains("sdk_x86") ||
      Build.PRODUCT.contains("vbox86p") ||
      Build.PRODUCT.contains("emulator") ||
      Build.PRODUCT.contains("simulator")
    )

  val service = ApolloClientService(client, sessionRepository)
  private val restClient =
    RESTApiClient(sessionRepository = sessionRepository)

  private val sessionStore get() = sessionRepository.sessionStore
  private val restoreCredentialService = RestoreCredentialService(application)

  private fun syncRestoreCredential(removed: StoredSession? = null) {
    viewModelScope.launch {
      restoreCredentialService.sync(sessionStore.activeSession, removed, sessions.value.sessions)
    }
  }

  private fun removeSessionAndRestoreCredential(id: String) {
    val removed = sessions.value.sessions.firstOrNull { it.id == id }
    sessionStore.remove(id)
    syncRestoreCredential(removed)
  }
  val sessions: StateFlow<SessionsState> = sessionRepository.sessionStore.state

  val account = refreshableFlow(
    scope = viewModelScope,
    fetcher = {
      val sessionId = sessionStore.activeSession?.id
      service.currentUser().map { response -> recordCurrentUser(sessionId, response) }
    },
    initialValue = null
  )

  private fun recordCurrentUser(
    sessionId: String?,
    response: ApolloResponse<Home_CurrentUserActorQuery.Data>
  ): CurrentUserActorData? {
    if (sessionId == null || sessionStore.activeSession?.id != sessionId) {
      return null
    }
    val actor = response.data?.meActor?.currentUserActorData
    when {
      actor != null -> {
        val profile = actor.toSessionProfile()
        if (sessionStore.updateProfile(sessionId, profile)) {
          Toast.makeText(getApplication<Application>(), "You're already signed in as ${profile.username}.", Toast.LENGTH_SHORT).show()
        }
        syncRestoreCredential()
      }
      response.isRevokedSession() -> removeSessionAndRestoreCredential(sessionId)
    }
    return actor
  }

  val selectedTheme = persistedMutableStateFlow(
    scope = viewModelScope,
    readValue = { sessionRepository.getThemeSetting() },
    writeValue = { value ->
      sessionRepository.saveThemeSetting(value)
    }
  )

  val feedbackState = MutableStateFlow(FeedbackState())

  private val nsdDiscovery = NsdDiscovery(application, client)

  private val _isLocalNetworkPermissionGranted =
    MutableStateFlow(LocalNetworkPermission.isGranted(application))

  /** False only on Android 17+ until the user grants local network access, which NSD and dev-server loads need. */
  val isLocalNetworkPermissionGranted: StateFlow<Boolean> = _isLocalNetworkPermissionGranted

  fun refreshLocalNetworkPermission() {
    _isLocalNetworkPermissionGranted.value = LocalNetworkPermission.isGranted(getApplication<Application>())
  }
  val nsdPreferences = NsdPreferences(application)

  // Reactive trigger that re-emits whenever NSD preferences change
  private val _nsdPreferencesTrigger = MutableStateFlow(0)

  private val _isNsdRefreshing = MutableStateFlow(false)
  val isNsdRefreshing: StateFlow<Boolean> = _isNsdRefreshing

  private fun PackagerInfo.toDevSession(): DevSession {
    val newUrl = url
      .replace("https", "exps")
      .replace("http", "exp")
    return DevSession(
      url = newUrl,
      description = description,
      source = DevSessionSource.Desktop,
      hostname = newUrl,
      platform = DevSessionPlatform.Native,
      config = null,
      iconUrl = null
    )
  }

  private val remoteSnackSessions: StateFlow<List<DevSession>> = pollDevSessions {
    restClient.sendAuthenticatedApiV2Request<DevSessionResponse>(
      "development-sessions",
      typeOf<DevSessionResponse>()
    )
      .data
      .map { session ->
        session.copy(
          // The `development-sessions` not always contains source, but we can infer it based on the URL
          source = session.source ?: if (session.url.startsWith("exp://u.expo.dev")) {
            DevSessionSource.Snack
          } else {
            DevSessionSource.Desktop
          }
        )
      }
      .filter { session -> session.source == DevSessionSource.Snack }
  }.stateIn(
    scope = viewModelScope,
    started = SharingStarted.WhileSubscribed(5000),
    initialValue = emptyList()
  )

  private fun filterPackagers(packagers: Set<PackagerInfo>): Set<PackagerInfo> {
    val slugFilter = nsdPreferences.filterBySlug
    if (slugFilter.isNotBlank()) {
      return packagers.filter { it.slug == slugFilter }.toSet()
    }

    return packagers
  }

  val developmentServers: StateFlow<List<DevSession>> =
    combine(
      nsdDiscovery.discoveredPackagers,
      remoteSnackSessions,
      _nsdPreferencesTrigger
    ) { nsdPackagers, snackSessions, _ ->
      val nsdSessions = filterPackagers(nsdPackagers)
        .map { it.toDevSession() }

      (nsdSessions + snackSessions).sortedBy { it.url }
    }
      .stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = emptyList()
      )

  fun branch(branchName: String, appId: String): RefreshableFlow<BranchDetailsQuery.ById?> {
    return refreshableFlow(scope = viewModelScope, fetcher = {
      service.branchDetails(branchName, appId)
    }, initialValue = null)
  }

  fun branches(appId: String?, count: Int): Flow<List<BranchesForProjectQuery.UpdateBranch>> {
    return if (appId == null) {
      flow { emit(emptyList()) }
    } else {
      service.branches(appId, count)
    }
  }

  val selectedAccount: StateFlow<CurrentUserActorData.Account?> =
    sessions.combine(account.dataFlow) { state, currentUserData ->
      if (currentUserData == null) {
        return@combine null
      }
      val selectedId = state.activeSession?.selectedAccountId
      currentUserData.accounts.find { it.id == selectedId } ?: currentUserData.accounts.firstOrNull()
    }.stateIn(
      scope = viewModelScope,
      started = SharingStarted.WhileSubscribed(5000),
      initialValue = null
    )

  val apps = refreshableFlow(
    scope = viewModelScope,
    externalTrigger = selectedAccount,
    fetcher = { account -> service.apps(account?.name ?: "", count = 5) },
    initialValue = emptyList()
  )

  val appsPaginatorRefreshableFlow =
    refreshableFlow(
      scope = viewModelScope,
      externalTrigger = selectedAccount,
      fetcher = { account ->
        flow<CursorPaginator<Home_AccountAppsQuery.Node>> {
          val paginator = service.apps(account?.name ?: "")

          emit(paginator)
        }
      },
      initialValue = null
    )

  fun app(appId: String): Flow<ProjectsQuery.ById?> {
    return service.app(appId)
  }

  fun branchesPaginatorRefreshableFlow(appId: String): RefreshableFlow<Paginator<BranchesForProjectQuery.UpdateBranch>?> {
    return refreshableFlow(
      scope = viewModelScope,
      externalTrigger = selectedAccount,
      fetcher = { _ ->
        flow<Paginator<BranchesForProjectQuery.UpdateBranch>> {
          emit(service.branches(appId = appId))
        }
      },
      initialValue = null
    )
  }

  val snacks = refreshableFlow(
    scope = viewModelScope,
    externalTrigger = selectedAccount,
    fetcher = { account -> service.snacks(account?.name ?: "", count = 5) },
    initialValue = emptyList()
  )

  fun login() {
    authLauncher.launch(AuthRequestType.LOGIN)
  }

  fun onNewAuthSession(sessionSecret: String) {
    if (sessionStore.activeSession != null) {
      clearRecents()
    }
    sessionStore.add(sessionSecret)
    syncRestoreCredential()
  }

  private val nsdPreferencesListener: () -> Unit = {
    _nsdPreferencesTrigger.value++
  }

  init {
    viewModelScope.launch {
      if (sessions.value.sessions.isEmpty()) {
        val sessionSecret = restoreCredentialService.restore()
        if (sessionSecret != null && sessions.value.sessions.isEmpty()) {
          sessionStore.add(sessionSecret)
        }
      }
      restoreCredentialService.sync(sessionStore.activeSession, knownSessions = sessions.value.sessions)
    }

    sessions
      .map { it.activeSessionId }
      .distinctUntilChanged()
      .drop(1)
      .onEach {
        service.clearCache()
        account.refresh()
      }
      .launchIn(viewModelScope)

    homeActivityEvents
      .onEach { event ->
        when (event) {
          is HomeActivityEvent.AccountDeleted -> {
            logout()
          }
        }
      }
      .launchIn(viewModelScope)
    lastCrashDate = exponentHistoryService.getLastCrashDate()

    combine(
      apps.dataFlow,
      snacks.dataFlow
    ) { appsList, snacksList ->
      updateUserReviewState(appsList.size, snacksList.size)
    }.launchIn(viewModelScope)

    // NSD needs the local network permission on Android 17, so start discovery once it is granted.
    isLocalNetworkPermissionGranted
      .onEach { isGranted ->
        if (isGranted) {
          nsdDiscovery.start()
          nsdDiscovery.resumeHealthCheck()
        }
      }
      .launchIn(viewModelScope)

    // Re-filter when NSD preferences change
    nsdPreferences.addOnChangeListener(nsdPreferencesListener)
  }

  fun refreshNsd() {
    viewModelScope.launch {
      _isNsdRefreshing.value = true
      nsdDiscovery.restart()
      delay(2000) // Brief delay for UX so the refresh indicator is visible
      _isNsdRefreshing.value = false
    }
  }

  override fun onCleared() {
    super.onCleared()
    nsdPreferences.removeOnChangeListener(nsdPreferencesListener)
    nsdDiscovery.stop()
  }

  val snacksPaginatorRefreshableFlow =
    refreshableFlow(
      scope = viewModelScope,
      externalTrigger = selectedAccount,
      fetcher = { account ->
        flow<CursorPaginator<Home_AccountSnacksQuery.Node>> {
          emit(service.snacks(account?.name ?: ""))
        }
      },
      initialValue = null
    )

  fun logout() {
    sessionStore.activeSession?.let { removeSessionAndRestoreCredential(it.id) }
    clearRecents()
  }

  fun logout(sessionId: String) {
    if (sessionId == sessionStore.activeSession?.id) {
      logout()
    } else {
      removeSession(sessionId)
    }
  }

  fun switchSession(id: String) {
    clearRecents()
    sessionStore.activate(id)
    syncRestoreCredential()
  }

  fun removeSession(id: String) {
    removeSessionAndRestoreCredential(id)
  }

  fun clearRecents() {
    exponentHistoryService.clearHistory()
  }

  fun selectAccount(accountId: String, sessionId: String) {
    sessionStore.selectAccount(accountId, sessionId)
    if (sessionId == sessionStore.activeSession?.id) {
      clearRecents()
    } else {
      switchSession(sessionId)
    }
  }

  fun sendFeedback(feedback: String, email: String) {
    viewModelScope.launch {
      feedbackState.update { it.copy(isSubmitting = true, error = null) }
      try {
        if (
          email.isNotBlank() &&
          !android.util.Patterns.EMAIL_ADDRESS.matcher(email).matches()
        ) {
          throw Exception("Please enter a valid email address.")
        }

        val metadata = mapOf(
          "os" to "${Build.VERSION.RELEASE}",
          "model" to Build.MODEL,
          "expoGoVersion" to expoVersion
        )

        val body = FeedbackBody(feedback, email, metadata)

        restClient.sendUnauthenticatedApiV2Request<Unit, FeedbackBody>(
          "feedback/expo-go-send",
          typeOf<Unit>(),
          body
        )
        feedbackState.update { it.copy(isSubmitting = false, isSubmitted = true) }
      } catch (e: Exception) {
        feedbackState.update { it.copy(isSubmitting = false, error = e.message) }
      }
    }
  }

  fun resetFeedbackState() {
    feedbackState.value = FeedbackState()
  }

  fun scanQR(
    context: Context,
    onSuccess: (String) -> Unit,
    onError: (String) -> Unit = {},
    onNoPlayServices: () -> Unit
  ) {
    if (isPlayServicesAvailable(context)) {
      val options = GmsBarcodeScannerOptions
        .Builder()
        .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
        .build()

      val scanner = GmsBarcodeScanning.getClient(context, options)

      scanner.startScan()
        .addOnSuccessListener { barcode ->
          val url = barcode.rawValue ?: run {
            onError("No QR code data found")
            return@addOnSuccessListener
          }
          onSuccess(url)
        }
        .addOnCanceledListener {
          onError("QR code scan cancelled")
        }
        .addOnFailureListener { exception ->
          onError("QR code scan failed: ${exception.message ?: "Unknown error"}")
        }
    } else {
      onNoPlayServices()
    }
  }

  /**
   * We should only prompt users to review the app if they seem to be
   * having a good experience, to check that we verify if the user
   * has not experienced any crashes in the last hour, and has at least
   * 5 apps or 5 snacks or has opened the app at least 50 times.
   * If the user dismisses the review section, we only show it again
   * after 15 days.
   */
  private suspend fun updateUserReviewState(appsCount: Int, snacksCount: Int) {
    val context = getApplication<Application>()

    val isStoreReviewAvailable = withContext(Dispatchers.IO) {
      if (!isDevice) {
        return@withContext false
      }
      try {
        ReviewManagerFactory.create(context)
        true
      } catch (_: Exception) {
        false
      }
    }

    val info = withContext(Dispatchers.IO) {
      val json = userReviewPrefs.getString(USER_REVIEW_INFO_PREFS_KEY, null)
      json?.let { gson.fromJson(it, UserReviewInfo::class.java) } ?: UserReviewInfo()
    }

    val timeNow = Date()
    val noRecentCrashes = lastCrashDate?.let { timeNow.time - it > 60 * 60 * 1000 } ?: true
    val noRecentDismisses =
      info.lastDismissDate?.let { timeNow.time - it > 15L * 24 * 60 * 60 * 1000 } ?: true

    val shouldShow = isStoreReviewAvailable &&
      info.askedForNativeReviewDate == null &&
      info.showFeedbackFormDate == null &&
      noRecentCrashes &&
      noRecentDismisses &&
      (info.appOpenedCounter >= 50 || appsCount >= 5 || snacksCount >= 5)

    userReviewState.update { it.copy(shouldShow = shouldShow) }
  }

  fun requestStoreReview(activity: Activity) {
    updateUserReviewInfo { it.copy(askedForNativeReviewDate = Date().time) }
    val manager = ReviewManagerFactory.create(activity)
    manager.requestReviewFlow().addOnCompleteListener { task ->
      if (task.isSuccessful) {
        manager.launchReviewFlow(activity, task.result)
      } else {
        EXL.e("HomeAppViewModel", "Failed to launch in-app review: ${task.exception?.message}")
      }
    }
    userReviewState.update { it.copy(shouldShow = false) }
  }

  fun dismissReviewSection() {
    updateUserReviewInfo { it.copy(lastDismissDate = Date().time) }
    userReviewState.update { it.copy(shouldShow = false) }
  }

  fun provideFeedback() {
    updateUserReviewInfo { it.copy(showFeedbackFormDate = Date().time) }
    userReviewState.update { it.copy(shouldShow = false) }
    // Navigation should be handled in the Composable
  }

  private fun updateUserReviewInfo(updateAction: (UserReviewInfo) -> UserReviewInfo) {
    viewModelScope.launch(Dispatchers.IO) {
      val currentInfo =
        userReviewPrefs.getString(USER_REVIEW_INFO_PREFS_KEY, null)
          ?.let { gson.fromJson(it, UserReviewInfo::class.java) }
          ?: UserReviewInfo()
      val newInfo = updateAction(currentInfo)
      userReviewPrefs.edit(commit = true) {
        putString(USER_REVIEW_INFO_PREFS_KEY, gson.toJson(newInfo))
      }
      updateUserReviewState(apps.dataFlow.value.size, snacks.dataFlow.value.size)
    }
  }

  private fun isPlayServicesAvailable(context: Context): Boolean {
    val googleApiAvailability = GoogleApiAvailability.getInstance()
    val resultCode = googleApiAvailability.isGooglePlayServicesAvailable(context)
    return resultCode == ConnectionResult.SUCCESS
  }
}

class RefreshableFlow<T>(
  val dataFlow: StateFlow<T>,
  val loadingFlow: StateFlow<Boolean>,
  val refresh: () -> Unit
)

@OptIn(ExperimentalCoroutinesApi::class)
fun <T> refreshableFlow(
  scope: CoroutineScope,
  fetcher: () -> Flow<T>,
  initialValue: T
): RefreshableFlow<T> {
  val refreshTrigger = MutableSharedFlow<Unit>(replay = 1)
  val loadingState = MutableStateFlow(false)

  refreshTrigger.tryEmit(Unit)

  val stateFlow = refreshTrigger
    .flatMapLatest {
      fetcher()
        .onStart { loadingState.value = true }
        .onCompletion { loadingState.value = false }
    }
    .stateIn(
      scope = scope,
      started = SharingStarted.WhileSubscribed(5000),
      initialValue = initialValue
    )

  return RefreshableFlow(
    dataFlow = stateFlow,
    loadingFlow = loadingState,
    refresh = { refreshTrigger.tryEmit(Unit) }
  )
}

@OptIn(ExperimentalCoroutinesApi::class)
fun <T, U> refreshableFlow(
  scope: CoroutineScope,
  externalTrigger: Flow<T>,
  initialValue: U,
  fetcher: (T) -> Flow<U>
): RefreshableFlow<U> {
  val manualRefreshTrigger = MutableSharedFlow<Unit>(replay = 1)
  val loadingState = MutableStateFlow(false)

  val combinedTrigger = externalTrigger.combine(
    manualRefreshTrigger.onStart { emit(Unit) }
  ) { triggerValue, _ ->
    triggerValue
  }

  val dataFlow = combinedTrigger
    .flatMapLatest { triggerValue ->
      fetcher(triggerValue)
        .onStart { loadingState.value = true }
        .onCompletion { loadingState.value = false }
    }
    .stateIn(
      scope = scope,
      started = SharingStarted.WhileSubscribed(5000),
      initialValue = initialValue
    )

  return RefreshableFlow(
    dataFlow = dataFlow,
    loadingFlow = loadingState,
    refresh = { manualRefreshTrigger.tryEmit(Unit) }
  )
}

@OptIn(ExperimentalForInheritanceCoroutinesApi::class)
fun <T> persistedMutableStateFlow(
  scope: CoroutineScope,
  readValue: () -> T,
  writeValue: (T) -> Unit
): MutableStateFlow<T> {
  return object : MutableStateFlow<T> {

    private val _state = MutableStateFlow(readValue())

    override var value: T
      get() = _state.value
      set(value) {
        if (_state.value != value) {
          _state.value = value
          scope.launch { writeValue(value) }
        }
      }

    override val subscriptionCount: StateFlow<Int>
      get() = _state.subscriptionCount

    override fun compareAndSet(expect: T, update: T): Boolean {
      val result = _state.compareAndSet(expect, update)
      if (result) {
        scope.launch { writeValue(update) }
      }
      return result
    }

    override suspend fun emit(value: T) {
      _state.emit(value)
      writeValue(value)
    }

    override fun tryEmit(value: T): Boolean {
      val result = _state.tryEmit(value)
      if (result) {
        scope.launch { writeValue(value) }
      }
      return result
    }

    override val replayCache: List<T>
      get() = _state.replayCache

    @ExperimentalCoroutinesApi
    override fun resetReplayCache() {
      _state.resetReplayCache()
    }

    override suspend fun collect(collector: FlowCollector<T>): Nothing {
      _state.collect(collector)
    }
  }
}
