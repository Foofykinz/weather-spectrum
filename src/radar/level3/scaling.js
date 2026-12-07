// Data level -> physical value, per Level III product.
// Shared by the worker (coloring) and the map (tap to read), so both always agree.
// Parameters come from each file's own header (halfwords 31-46).
//
//  159 ZDR, 161 CC, 163 KDP: value = (level - offset) / scale, with float32
//      scale/offset; level 0 = below signal threshold, 1 = range folded.
//  134 Digital VIL (kg/m²): linear below a "log start" level, logarithmic
//      above; parameters stored as 16-bit custom floats. Level 0 = below
//      threshold, 1 = flagged (no data).
//  135 Enhanced Echo Tops (kft): value = (level & mask) / scale - offset; the
//      "topped" bit means the echo extends above the highest scanned tilt.
//      Masked level 0 = below threshold, 1 = bad data.

// 16-bit float used by Level III headers: 1 sign bit, 5 exponent bits, 10 fraction bits.
export function float16(v) {
  const sign = (v >> 15) & 1;
  const exp = (v >> 10) & 0x1f;
  const frac = v & 0x3ff;
  const x = exp ? 2 ** (exp - 16) * (1 + frac / 1024) : frac / 512;
  return sign ? -x : x;
}

// 8-bit ZDR (Level III 159, and Level II ZDR re-coded to it) holds -7.875 to +7.9375 dB: its end
// levels stand for that value or beyond (the Level II data runs about -13 to +20 dB), so a reading
// there says so rather than passing a capped value off as exact.
const zdrLimit = (n) => (n === 255 ? 'at-or-above' : n === 2 ? 'at-or-below' : null);
const noLimit = () => null;

export function makeScaler(m) {
  const t = m.thresholds;
  const withLimit = (s) => ({ limit: m.product === 159 || (m.product === 'L2' && m.recoded) ? zdrLimit : noLimit, ...s });
  switch (m.product) {
    // 153 super-res reflectivity (dBZ), 154 super-res velocity (m/s), and
    // their older archive forms 94 (reflectivity, 1 km x 1 deg) and 99
    // (velocity, 0.25 km x 1 deg), all encoded the same way:
    // halfword 31 = minimum value x10 (signed), 32 = increment x10;
    // level 0 = below threshold, 1 = range folded, 2.. = data.
    case 94:
    case 99:
    case 153:
    case 154: {
      const min = (t[0] > 32767 ? t[0] - 65536 : t[0]) / 10;
      const inc = t[1] / 10;
      return withLimit({
        value: (n) => (n < 2 ? null : min + (n - 2) * inc),
        // Reflectivity is not range folded; its level 1 carries no data.
        flag: (n) => (n === 0 ? 'below-threshold' : n === 1 ? (m.product === 154 || m.product === 99 ? 'range-folded' : 'no-data') : null),
        topped: () => false,
      });
    }
    case 159:
    case 161:
    case 163:
      return withLimit({
        value: (n) => (n < 2 ? null : (n - m.offset) / m.scale),
        flag: (n) => (n === 0 ? 'below-threshold' : n === 1 ? 'range-folded' : null),
        topped: () => false,
      });
    case 134: {
      const linScale = float16(t[0]);
      const linOffset = float16(t[1]);
      const logStart = t[2];
      const logScale = float16(t[3]);
      const logOffset = float16(t[4]);
      return withLimit({
        value: (n) => (n < 2 ? null : n < logStart ? (n - linOffset) / linScale : Math.exp((n - logOffset) / logScale)),
        flag: (n) => (n === 0 ? 'below-threshold' : n === 1 ? 'no-data' : null),
        topped: () => false,
      });
    }
    case 135: {
      const [mask, scale, offset, toppedMask] = t;
      return withLimit({
        value: (n) => ((n & mask) < 2 ? null : (n & mask) / scale - offset),
        flag: (n) => ((n & mask) === 0 ? 'below-threshold' : (n & mask) === 1 ? 'no-data' : null),
        topped: (n) => (n & toppedMask) !== 0,
      });
    }
    // Level II moments (REF, VEL, RHO): value = (code - offset) / scale from
    // each moment block; code 0 = below threshold, 1 = range folded.
    case 'L2':
      return withLimit({
        value: (n) => (n < 2 ? null : (n - m.offset) / m.scale),
        flag: (n) => (n === 0 ? 'below-threshold' : n === 1 ? (m.moment === 'VEL' ? 'range-folded' : 'no-data') : null),
        topped: () => false,
      });
    default:
      throw new Error(`No scaling defined for product ${m.product}.`);
  }
}
