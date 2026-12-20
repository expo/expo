// Copyright 2026-present 650 Industries. All rights reserved.

#include "Utf16Transcoding.h"

#if defined(__ARM_NEON)
#include <arm_neon.h>
#endif

namespace expo {

namespace {

/**
 Encodes the code units from `index` up to `end` one at a time and returns the index after the last
 unit it read. A high surrogate at `end - 1` also reads its low surrogate at `end` when `end` is less
 than `count`, so the returned index can be `end + 1`.
 */
size_t transcodeScalar(const uint16_t *units, size_t index, size_t end, size_t count, uint8_t *&output) noexcept {
  while (index < end) {
    uint32_t scalar = units[index++];
    if (scalar >= 0xD800 && scalar <= 0xDFFF) {
      if (scalar < 0xDC00 && index < count && (units[index] & 0xFC00) == 0xDC00) {
        scalar = 0x10000 + ((scalar - 0xD800) << 10) + (units[index] - 0xDC00);
        index++;
      } else {
        scalar = 0xFFFD;
      }
    }
    if (scalar < 0x80) {
      *output++ = static_cast<uint8_t>(scalar);
    } else if (scalar < 0x800) {
      output[0] = static_cast<uint8_t>(0xC0 | (scalar >> 6));
      output[1] = static_cast<uint8_t>(0x80 | (scalar & 0x3F));
      output += 2;
    } else if (scalar < 0x10000) {
      output[0] = static_cast<uint8_t>(0xE0 | (scalar >> 12));
      output[1] = static_cast<uint8_t>(0x80 | ((scalar >> 6) & 0x3F));
      output[2] = static_cast<uint8_t>(0x80 | (scalar & 0x3F));
      output += 3;
    } else {
      output[0] = static_cast<uint8_t>(0xF0 | (scalar >> 18));
      output[1] = static_cast<uint8_t>(0x80 | ((scalar >> 12) & 0x3F));
      output[2] = static_cast<uint8_t>(0x80 | ((scalar >> 6) & 0x3F));
      output[3] = static_cast<uint8_t>(0x80 | (scalar & 0x3F));
      output += 4;
    }
  }
  return index;
}

#if defined(__ARM_NEON)

/**
 Byte shuffles for `vqtbl1q_u8` that remove the unused bytes from a register of encoded code units.
 Entries past the length are 0xFF, which makes `vqtbl1q_u8` write zeros there.
 */
struct ShuffleTables {
  // 8 code units below U+0800 in 16-bit lanes: the ASCII byte or the lead byte in the low byte, and the
  // continuation byte in the high byte. Bit `i` of the index is set when lane `i` is ASCII, which drops
  // its high byte. The length is 16 minus the number of set bits.
  uint8_t oneOrTwoBytes[256][16];
  // 4 lanes of 32 bits with 1 to 3 bytes each, from the low byte up. Bits `2i` and `2i + 1` of the index
  // hold the number of bytes after the first one in lane `i` (0 to 2).
  uint8_t upToThreeBytes[256][16];
  uint8_t upToThreeBytesLength[256];
};

constexpr ShuffleTables makeShuffleTables() {
  ShuffleTables tables{};
  for (int index = 0; index < 256; index++) {
    int length = 0;
    for (int lane = 0; lane < 8; lane++) {
      tables.oneOrTwoBytes[index][length++] = static_cast<uint8_t>(lane * 2);
      if ((index & (1 << lane)) == 0) {
        tables.oneOrTwoBytes[index][length++] = static_cast<uint8_t>(lane * 2 + 1);
      }
    }
    for (; length < 16; length++) {
      tables.oneOrTwoBytes[index][length] = 0xFF;
    }

    length = 0;
    for (int lane = 0; lane < 4; lane++) {
      const int continuationBytes = (index >> (lane * 2)) & 3;
      for (int byte = 0; byte <= continuationBytes && byte < 3; byte++) {
        tables.upToThreeBytes[index][length++] = static_cast<uint8_t>(lane * 4 + byte);
      }
    }
    tables.upToThreeBytesLength[index] = static_cast<uint8_t>(length);
    for (; length < 16; length++) {
      tables.upToThreeBytes[index][length] = 0xFF;
    }
  }
  return tables;
}

constexpr ShuffleTables shuffleTables = makeShuffleTables();

/**
 Writes 8 lanes of 1 to 3 bytes each and returns the output pointer after the last byte. The lanes of
 `first`, `second` and `third` hold the bytes in their low 8 bits. `hasSecond` and `hasThird` select
 the lanes that write the second and the third byte.
 */
inline uint8_t *storeEncodedLanes(
  uint16x8_t first,
  uint16x8_t second,
  uint16x8_t third,
  uint16x8_t hasSecond,
  uint16x8_t hasThird,
  uint8_t *output
) noexcept {
  const uint16x8_t laneWeights = {1, 4, 16, 64, 1, 4, 16, 64};
  const uint16x8_t firstTwo = vorrq_u16(first, vshlq_n_u16(second, 8));
  // 32-bit lanes with the first, second and third byte, then a byte that is never written.
  const uint8x16_t lowHalf = vreinterpretq_u8_u16(vzip1q_u16(firstTwo, third));
  const uint8x16_t highHalf = vreinterpretq_u8_u16(vzip2q_u16(firstTwo, third));
  const uint16x8_t weights = vaddq_u16(vandq_u16(hasSecond, laneWeights), vandq_u16(hasThird, laneWeights));
  const unsigned lowIndex = vaddv_u16(vget_low_u16(weights));
  const unsigned highIndex = vaddv_u16(vget_high_u16(weights));
  vst1q_u8(output, vqtbl1q_u8(lowHalf, vld1q_u8(shuffleTables.upToThreeBytes[lowIndex])));
  output += shuffleTables.upToThreeBytesLength[lowIndex];
  vst1q_u8(output, vqtbl1q_u8(highHalf, vld1q_u8(shuffleTables.upToThreeBytes[highIndex])));
  return output + shuffleTables.upToThreeBytesLength[highIndex];
}

#endif // __ARM_NEON

} // namespace

size_t transcodeUtf16ToUtf8(const uint16_t *units, size_t count, uint8_t *output) noexcept {
  uint8_t *const start = output;
  size_t index = 0;
#if defined(__ARM_NEON)
  // Each block of 8 code units writes at most 3 bytes per unit, and its stores reach at most 28 bytes
  // past where it starts. The output pointer stays within 3 bytes per unit read, so with the 16 extra
  // bytes of the output buffer, no store goes past its end.
  const uint16x8_t laneBits = {1, 2, 4, 8, 16, 32, 64, 128};
  const uint16x8_t zero = vdupq_n_u16(0);
  while (index + 8 <= count) {
    const uint16x8_t block = vld1q_u16(units + index);
    const uint16_t maxUnit = vmaxvq_u16(block);
    if (maxUnit < 0x80) {
      vst1_u8(output, vmovn_u16(block));
      output += 8;
      index += 8;
      continue;
    }
    const uint16x8_t isAscii = vcltq_u16(block, vdupq_n_u16(0x80));
    const uint16x8_t lowBits = vorrq_u16(vandq_u16(block, vdupq_n_u16(0x3F)), vdupq_n_u16(0x80));
    if (maxUnit < 0x800) {
      // A unit becomes `110xxxxx 10xxxxxx`, or stays one byte when it is ASCII.
      const uint16x8_t lead = vorrq_u16(vshrq_n_u16(block, 6), vdupq_n_u16(0xC0));
      const uint16x8_t encoded = vbslq_u16(isAscii, block, vorrq_u16(lead, vshlq_n_u16(lowBits, 8)));
      const unsigned asciiLanes = vaddvq_u16(vandq_u16(isAscii, laneBits));
      const uint8x16_t shuffle = vld1q_u8(shuffleTables.oneOrTwoBytes[asciiLanes]);
      vst1q_u8(output, vqtbl1q_u8(vreinterpretq_u8_u16(encoded), shuffle));
      output += 16 - __builtin_popcount(asciiLanes);
      index += 8;
      continue;
    }
    // A unit becomes `0xxxxxxx`, `110xxxxx 10xxxxxx` or `1110xxxx 10xxxxxx 10xxxxxx`.
    const uint16x8_t isSurrogate = vceqq_u16(vandq_u16(block, vdupq_n_u16(0xF800)), vdupq_n_u16(0xD800));
    const uint16x8_t hasThreeBytes = vbicq_u16(vcgeq_u16(block, vdupq_n_u16(0x800)), isSurrogate);
    const uint16x8_t lead2 = vorrq_u16(vshrq_n_u16(block, 6), vdupq_n_u16(0xC0));
    const uint16x8_t lead3 = vorrq_u16(vshrq_n_u16(block, 12), vdupq_n_u16(0xE0));
    const uint16x8_t middleBits = vorrq_u16(vandq_u16(vshrq_n_u16(block, 6), vdupq_n_u16(0x3F)), vdupq_n_u16(0x80));
    uint16x8_t first = vbslq_u16(isAscii, block, vbslq_u16(hasThreeBytes, lead3, lead2));
    uint16x8_t second = vbslq_u16(hasThreeBytes, middleBits, lowBits);
    if (vmaxvq_u16(isSurrogate) == 0) {
      output = storeEncodedLanes(first, second, lowBits, vmvnq_u16(isAscii), hasThreeBytes, output);
      index += 8;
      continue;
    }
    // Every low surrogate must follow a high surrogate, and every high surrogate must precede a low one.
    // A high surrogate in the last lane is checked with the next block. A low surrogate in the first lane
    // is unpaired, because a block never starts in the middle of a pair.
    const uint16x8_t surrogateKind = vandq_u16(block, vdupq_n_u16(0xFC00));
    const uint16x8_t isHigh = vceqq_u16(surrogateKind, vdupq_n_u16(0xD800));
    const uint16x8_t isLow = vceqq_u16(surrogateKind, vdupq_n_u16(0xDC00));
    if (vmaxvq_u16(veorq_u16(isLow, vextq_u16(zero, isHigh, 7))) != 0) {
      // Unpaired surrogates take the scalar loop for this block. A pair that starts in its last unit is
      // read whole, and the next block starts after it.
      index = transcodeScalar(units, index, index + 8, count, output);
      continue;
    }
    // A pair becomes `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx`. The lane of the high surrogate writes the first
    // 2 bytes and the lane of the low surrogate writes the last 2, so every lane writes 1 to 3 bytes.
    // `upper` is the code point without its low 10 bits, which come from the low surrogate.
    const uint16x8_t tenBits = vandq_u16(block, vdupq_n_u16(0x3FF));
    const uint16x8_t upper = vaddq_u16(tenBits, vdupq_n_u16(0x40));
    const uint16x8_t highFirst = vorrq_u16(vshrq_n_u16(upper, 8), vdupq_n_u16(0xF0));
    const uint16x8_t highSecond = vorrq_u16(vandq_u16(vshrq_n_u16(upper, 2), vdupq_n_u16(0x3F)), vdupq_n_u16(0x80));
    // The third byte takes the 2 lowest bits of `upper`, which are the 2 lowest bits of the high surrogate
    // in the previous lane.
    const uint16x8_t previous = vextq_u16(zero, block, 7);
    const uint16x8_t lowFirst = vorrq_u16(
      vorrq_u16(vshlq_n_u16(vandq_u16(previous, vdupq_n_u16(3)), 4), vshrq_n_u16(tenBits, 6)),
      vdupq_n_u16(0x80)
    );
    // The fourth byte is `lowBits`, which `second` already holds for the low surrogate's lane.
    first = vbslq_u16(isSurrogate, vbslq_u16(isHigh, highFirst, lowFirst), first);
    second = vbslq_u16(isHigh, highSecond, second);
    output = storeEncodedLanes(first, second, lowBits, vmvnq_u16(isAscii), hasThreeBytes, output);
    if (vgetq_lane_u16(isHigh, 7) != 0) {
      // The low surrogate of the last lane is in the next block. Remove the 2 bytes of the last lane, and
      // start the next block at the high surrogate.
      output -= 2;
      index += 7;
    } else {
      index += 8;
    }
  }
#endif
  transcodeScalar(units, index, count, count, output);
  return static_cast<size_t>(output - start);
}

} // namespace expo
