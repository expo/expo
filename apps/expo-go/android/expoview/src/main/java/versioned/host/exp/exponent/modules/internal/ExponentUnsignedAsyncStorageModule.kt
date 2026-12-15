// Copyright 2015-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.internal

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import host.exp.exponent.kernel.KernelProvider
import org.asyncstorage.AsyncStorageModule
import org.asyncstorage.NativeAsyncStorageSpec

class ExponentUnsignedAsyncStorageModule(reactContext: ReactApplicationContext) :
  NativeAsyncStorageSpec(reactContext) {
  override fun getName() = AsyncStorageModule.NAME

  override fun canOverrideExistingModule() = true

  private fun fail() = KernelProvider.instance.handleError("Can't use AsyncStorage in unsigned Experience.")

  override fun getValues(db: String, keys: ReadableArray, promise: Promise) = fail()

  override fun setValues(db: String, values: ReadableArray, promise: Promise) = fail()

  override fun removeValues(db: String, keys: ReadableArray, promise: Promise) = fail()

  override fun getKeys(db: String, promise: Promise) = fail()

  override fun clearStorage(db: String, promise: Promise) = fail()

  override fun legacy_multiGet(keys: ReadableArray, promise: Promise) = fail()

  override fun legacy_multiSet(kvPairs: ReadableArray, promise: Promise) = fail()

  override fun legacy_multiRemove(keys: ReadableArray, promise: Promise) = fail()

  override fun legacy_multiMerge(kvPairs: ReadableArray, promise: Promise) = fail()

  override fun legacy_getAllKeys(promise: Promise) = fail()

  override fun legacy_clear(promise: Promise) = fail()
}
