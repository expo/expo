// Copyright 2018-present 650 Industries. All rights reserved.

#import <Foundation/Foundation.h>

@protocol EXConstantsInterface

- (NSDictionary *)constants;

@optional

- (NSDictionary *)manifest;
- (NSArray<NSString *> *)systemFontNames;

@end
