// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <cstddef>
#include <cstdint>

// All pointers in this header are non-null.
#pragma clang assume_nonnull begin

namespace expo {

/**
 Writes the UTF-8 encoding of the `count` UTF-16 code units to `output` and returns the number of
 bytes written. An unpaired surrogate becomes U+FFFD, one per code unit, like `String(decoding:as:)`
 does, so the output is always valid UTF-8.

 `output` must hold at least `3 * count + 16` bytes: 3 bytes per code unit, and 16 more because the
 vector stores can write past the last encoded byte.
 */
size_t transcodeUtf16ToUtf8(const uint16_t *units, size_t count, uint8_t *output) noexcept;

} // namespace expo

#pragma clang assume_nonnull end

#endif // __cplusplus
