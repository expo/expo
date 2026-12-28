// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.fetch

import android.util.Log
import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.blob.BlobModule
import com.facebook.react.modules.network.CookieJarContainer
import com.facebook.react.modules.network.ForwardingCookieHandler
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.errors.ModuleDestroyedException
import expo.modules.kotlin.Promise
import expo.modules.kotlin.devtools.addExpoNetworkReporter
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.exception.toCodedException
import expo.modules.kotlin.jni.NativeArrayBuffer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.services.FilePermissionService
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import okhttp3.JavaNetCookieJar
import java.net.URL

@Suppress("unused")
class ExpoFetchModule : Module() {
  private val client by lazy {
    OkHttpClientProvider.createClient(reactContext)
      .newBuilder()
      .addInterceptor(
        OkHttpFileUrlInterceptor(reactContext) { path ->
          appContext.filePermission.getPathPermissions(reactContext, path).contains(FilePermissionService.Permission.READ)
        }
      )
      // After the file interceptor, so `file://` requests stay out of the Network panel, and before
      // the compression one, so the reported body is the decoded one the caller reads.
      .addExpoNetworkReporter()
      .addInterceptor(TransparentCompressionInterceptor)
      .build()
  }
  private val cookieHandler by lazy { ForwardingCookieHandler() }
  private val cookieJarContainer by lazy { client.cookieJar as CookieJarContainer }

  private val reactContext: ReactContext
    get() = appContext.reactContext as? ReactContext ?: throw Exceptions.ReactContextLost()

  private val moduleCoroutineScope by lazy {
    CoroutineScope(
      appContext.modulesQueue.coroutineContext +
        CoroutineName("expo.modules.fetch.CoroutineScope")
    )
  }

  override fun definition() = ModuleDefinition {
    Name("ExpoFetchModule")

    OnCreate {
      cookieJarContainer.setCookieJar(JavaNetCookieJar(cookieHandler))
    }

    // TODO(kudo,20260706): remove this when we install expo-blob as globalThis.Blob
    AsyncFunction("unstable_createBlobData") { data: ByteArray ->
      val blobModule = reactContext.getNativeModule(BlobModule::class.java)
        ?: throw FetchBlobModuleUnavailableException()
      return@AsyncFunction blobModule.store(data)
    }

    OnDestroy {
      cookieHandler.destroy()
      cookieJarContainer.removeCookieJar()

      try {
        moduleCoroutineScope.cancel(ModuleDestroyedException())
      } catch (e: IllegalStateException) {
        Log.e(TAG, "The scope does not have a job in it")
      }
    }

    Class(NativeResponse::class) {
      Constructor {
        return@Constructor NativeResponse(appContext, moduleCoroutineScope)
      }

      AsyncFunction("startStreaming") { response: NativeResponse ->
        return@AsyncFunction response.startStreaming()
      }

      AsyncFunction("cancelStreaming") { response: NativeResponse, _: String ->
        response.cancelStreaming()
      }

      Property("bodyUsed") { response: NativeResponse ->
        response.bodyUsed
      }

      Property("_rawHeaders") { response: NativeResponse ->
        response.responseInit?.headers ?: emptyList()
      }

      Property("status") { response: NativeResponse ->
        response.responseInit?.status ?: -1
      }

      Property("statusText") { response: NativeResponse ->
        response.responseInit?.statusText ?: ""
      }

      Property("url") { response: NativeResponse ->
        response.responseInit?.url ?: ""
      }

      Property("redirected") { response: NativeResponse ->
        response.responseInit?.redirected ?: false
      }

      AsyncFunction("arrayBuffer") { response: NativeResponse, promise: Promise ->
        response.waitForStates(
          listOf(ResponseState.BODY_COMPLETED, ResponseState.ERROR_RECEIVED)
        ) { state ->
          if (state == ResponseState.ERROR_RECEIVED) {
            promise.reject(response.error?.toCodedException() ?: FetchUnknownException())
            return@waitForStates
          }
          val data = response.sink.finalize(directBuffer = true)
          promise.resolve(NativeArrayBuffer(data))
        }
      }

      AsyncFunction("text") { response: NativeResponse, promise: Promise ->
        response.waitForStates(
          listOf(ResponseState.BODY_COMPLETED, ResponseState.ERROR_RECEIVED)
        ) { state ->
          if (state == ResponseState.ERROR_RECEIVED) {
            promise.reject(response.error?.toCodedException() ?: FetchUnknownException())
            return@waitForStates
          }
          val data = response.sink.finalize(directBuffer = false).array()
          val text = data.toString(Charsets.UTF_8)
          promise.resolve(text)
        }
      }
    }

    Class(NativeRequest::class) {
      Constructor { response: NativeResponse ->
        return@Constructor NativeRequest(appContext, response)
      }

      AsyncFunction("start") {
          request: NativeRequest,
          url: URL,
          requestInit: NativeRequestInit,
          requestBody: ByteArray?,
          promise: Promise ->
        request.start(client, url, requestInit, requestBody)
        request.response.waitForStates(
          listOf(
            ResponseState.RESPONSE_RECEIVED,
            ResponseState.ERROR_RECEIVED
          )
        ) { state ->
          if (state == ResponseState.RESPONSE_RECEIVED) {
            promise.resolve()
          } else if (state == ResponseState.ERROR_RECEIVED) {
            promise.reject(request.response.error?.toCodedException() ?: FetchUnknownException())
          }
        }
      }

      AsyncFunction("cancel") { request: NativeRequest ->
        request.cancel()
      }
    }
  }

  companion object {
    private val TAG = ExpoFetchModule::class.java.simpleName
  }
}
