package expo.modules.structuredheaders

import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.abs

@JvmInline
value class StructuredDecimal private constructor(val scaledValue: Long) : Comparable<StructuredDecimal> {
  fun toDouble(): Double = scaledValue / 1000.0

  fun toBigDecimal(): BigDecimal = BigDecimal.valueOf(scaledValue, 3)

  internal fun serializeTo(sb: StringBuilder) {
    if (scaledValue < 0L) {
      sb.append('-')
    }
    val absValue = abs(scaledValue)
    val integerPart = absValue / 1000L
    val fractionalPart = (absValue % 1000L).toInt()

    sb.append(integerPart).append('.')
    if (fractionalPart == 0) {
      sb.append('0')
      return
    }

    val d1 = fractionalPart / 100
    val d2 = (fractionalPart / 10) % 10
    val d3 = fractionalPart % 10

    sb.append(('0'.code + d1).toChar())
    if (d2 != 0 || d3 != 0) {
      sb.append(('0'.code + d2).toChar())
    }
    if (d3 != 0) {
      sb.append(('0'.code + d3).toChar())
    }
  }

  override fun toString(): String = buildString(20) { serializeTo(this) }

  override fun compareTo(other: StructuredDecimal): Int = scaledValue.compareTo(other.scaledValue)

  companion object {
    const val MIN_SCALED_VALUE: Long = -999_999_999_999_999L
    const val MAX_SCALED_VALUE: Long = 999_999_999_999_999L
    const val SCALE: Long = 1000L

    private val THOUSAND = BigDecimal(1000)
    private val MIN_BIG_DECIMAL = BigDecimal.valueOf(MIN_SCALED_VALUE)
    private val MAX_BIG_DECIMAL = BigDecimal.valueOf(MAX_SCALED_VALUE)
    private val MIN_EXCLUSIVE_LIMIT = BigDecimal("-1000000000000")
    private val MAX_EXCLUSIVE_LIMIT = BigDecimal("1000000000000")
    private val MIN_NONZERO_MAGNITUDE = BigDecimal("0.0001")

    fun ofScaled(scaledValue: Long): StructuredDecimal {
      if (scaledValue !in MIN_SCALED_VALUE..MAX_SCALED_VALUE) {
        throw StructuredHeadersException("Structured header decimal out of range: $scaledValue")
      }
      return StructuredDecimal(scaledValue)
    }

    fun of(value: Double): StructuredDecimal {
      if (!value.isFinite()) {
        throw StructuredHeadersException("Invalid structured header decimal: $value")
      }
      return of(BigDecimal.valueOf(value))
    }

    fun of(value: BigDecimal): StructuredDecimal {
      if (value <= MIN_EXCLUSIVE_LIMIT || value >= MAX_EXCLUSIVE_LIMIT) {
        throw StructuredHeadersException("Structured header decimal out of range: $value")
      }
      if (value.abs() < MIN_NONZERO_MAGNITUDE) {
        return StructuredDecimal(0L)
      }
      val rounded = value.multiply(THOUSAND).setScale(0, RoundingMode.HALF_EVEN)
      if (rounded < MIN_BIG_DECIMAL || rounded > MAX_BIG_DECIMAL) {
        throw StructuredHeadersException("Structured header decimal out of range: $value")
      }
      return StructuredDecimal(rounded.longValueExact())
    }

    internal fun unchecked(scaledValue: Long): StructuredDecimal = StructuredDecimal(scaledValue)
  }
}
