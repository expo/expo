// Copyright 2015-present 650 Industries. All rights reserved.

#pragma once

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

BOOL EXUpdatesHasMLDSA87Fallback(void);
BOOL EXUpdatesVerifyMLDSA87(NSData *signature, NSData *message, NSData *publicKey);

NS_ASSUME_NONNULL_END
