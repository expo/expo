// Copyright 2015-present 650 Industries. All rights reserved.

#import <EXUpdates/EXUpdatesMLDSA87.h>

#if __has_include(<ExpoUpdatesSettings/ExpoUpdatesSettings.h>)
#import <ExpoUpdatesSettings/ExpoUpdatesSettings.h>
#endif

#if EX_UPDATES_ML_DSA_87_FALLBACK
// Keep the portable verifier private to this translation unit, including its SHAKE implementation.
#define MLD_CONFIG_PARAMETER_SET 87
#define MLD_CONFIG_NO_KEYPAIR_API
#define MLD_CONFIG_NO_SIGN_API
#define MLD_CONFIG_REDUCE_RAM
#define MLD_CONFIG_EXTERNAL_API_QUALIFIER static __attribute__((unused))
#define MLD_CONFIG_INTERNAL_API_QUALIFIER static __attribute__((unused))
#include "../../vendor/mldsa-native/mldsa/mldsa_native.h"
#endif

BOOL EXUpdatesHasMLDSA87Fallback(void)
{
#if EX_UPDATES_ML_DSA_87_FALLBACK
  return YES;
#else
  return NO;
#endif
}

BOOL EXUpdatesVerifyMLDSA87(NSData *signature, NSData *message, NSData *publicKey)
{
#if EX_UPDATES_ML_DSA_87_FALLBACK
  // The C API assumes fixed-size buffers and takes no lengths for these two arguments.
  if (signature.length != MLDSA87_BYTES || publicKey.length != MLDSA87_PUBLICKEYBYTES) {
    return NO;
  }
  const uint8_t *bytes = message.length ? message.bytes : (const uint8_t *)"";
  return PQCP_MLDSA_NATIVE_MLDSA87_verify(signature.bytes, bytes, message.length, NULL, 0, publicKey.bytes) == 0;
#else
  return NO;
#endif
}

#if EX_UPDATES_ML_DSA_87_FALLBACK
// Resolve the config from src/common.h without adding the vendor directory to global search paths.
#define MLD_CONFIG_FILE "../mldsa_native_config.h"
#include "../../vendor/mldsa-native/mldsa/mldsa_native.c"
#endif
