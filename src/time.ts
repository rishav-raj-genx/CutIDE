/**
 * Pure time and rational-rate domain.
 *
 * Times are safe integer microseconds (Us) in half-open [start, end)
 * intervals. Seconds exist at adapters only; no floating-point time in state.
 * Rates are positive rationals reduced by greatest common divisor.
 * Rounding uses wide integer intermediates with ties toward positive infinity.
 */

const MICROSECONDS_PER_SECOND = 1_000_000;
const MILLISECONDS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;
const FRACTION_DIGITS = 3;

export type Us = number & { readonly __UsBrand: unique symbol };

export function us(value: number): Us {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new Error(
      `CutIDE: invalid Us ${String(value)}; must be a non-negative finite integer`
    );
  }
  if (!Number.isSafeInteger(value)) {
    throw new Error(`CutIDE: Us ${String(value)} is not a safe integer`);
  }
  return value as Us;
}

export function usZero(): Us {
  return 0 as Us;
}

export function usToMs(usValue: Us): number {
  return usValue / MICROSECONDS_PER_SECOND;
}

export interface Rate {
  readonly numerator: number; // > 0
  readonly denominator: number; // > 0
}

function gcd(a: number, b: number): number {
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return a;
}

export function rate(numerator: number, denominator: number): Rate {
  if (!Number.isFinite(numerator) || !Number.isInteger(numerator) || numerator <= 0) {
    throw new Error(
      `CutIDE: invalid rate numerator ${String(numerator)}; must be a positive integer`
    );
  }
  if (
    !Number.isFinite(denominator) ||
    !Number.isInteger(denominator) ||
    denominator <= 0
  ) {
    throw new Error(
      `CutIDE: invalid rate denominator ${String(
        denominator
      )}; must be a positive integer`
    );
  }
  const g = gcd(numerator, denominator);
  return { numerator: numerator / g, denominator: denominator / g };
}

export function rateIsUnity(r: Rate): boolean {
  return r.numerator === 1 && r.denominator === 1;
}

// Round half toward positive infinity for num / den where num >= 0, den > 0.
function roundHalfUp(num: bigint, den: bigint): bigint {
  const q = num / den;
  const r = num % den;
  return 2n * r >= den ? q + 1n : q;
}

/**
 * Derive the presentation time (Us) of absolute frame `n` at `rate`.
 *
 * round(n * 1,000,000 * denominator / numerator) using wide integer
 * intermediates, round nearest with ties toward positive infinity. Never
 * repeatedly add rounded frame lengths.
 */
export function frameUs(rate: Rate, frameNumber: number): Us {
  if (!Number.isInteger(frameNumber) || frameNumber < 0) {
    throw new Error(
      `CutIDE: invalid frame number ${String(frameNumber)}; must be a non-negative integer`
    );
  }
  const num =
    BigInt(frameNumber) *
    BigInt(MICROSECONDS_PER_SECOND) *
    BigInt(rate.denominator);
  const den = BigInt(rate.numerator);
  const rounded = roundHalfUp(num, den);
  return us(Number(rounded));
}

/**
 * Map a timeline position to the corresponding source position at `rate`,
 * relative to `anchorUs`. source = anchor + round(timelineUs * rate).
 */
export function sourceAt(
  rate: Rate,
  timelineUs: Us,
  anchorUs: Us
): Us {
  const num = BigInt(timelineUs) * BigInt(rate.numerator);
  const den = BigInt(rate.denominator);
  const offset = roundHalfUp(num, den);
  return us(anchorUs + Number(offset));
}

const MSS = /^(\d+):(\d{2})(?:\.(\d{1,3}))?$/;
const HMSS = /^(\d+):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/;

function fractionToMs(digits: string): number {
  return Number(digits.padEnd(FRACTION_DIGITS, '0'));
}

function requireRange(
  value: number,
  min: number,
  max: number,
  kind: string
): void {
  if (value < min || value > max) {
    throw new Error(
      `CutIDE: invalid ${kind} ${String(value)}; must be in [${min}, ${max}]`
    );
  }
}

/**
 * Parse a timestamp into microseconds.
 *
 * Accepts m:ss, m:ss.fraction and h:mm:ss.fraction. Seconds and (in the
 * h:mm:ss form) minutes are strictly 0-59; minutes in m:ss form are
 * unbounded. Fraction has 1-3 digits, padded to milliseconds.
 *
 * Examples: "3:10" -> 190s, "1:20" -> 80s, "125:02.007" round trip.
 */
export function parseTime(input: string): Us {
  if (typeof input !== 'string' || input.length === 0) {
    throw new Error('CutIDE: invalid timestamp; expected a non-empty string');
  }

  let minutes: number;
  let seconds: number;
  let fractionMs: number;

  const m = input.match(MSS);
  if (m) {
    minutes = Number(m[1]);
    seconds = Number(m[2]);
    requireRange(seconds, 0, 59, 'seconds');
    fractionMs = m[3] === undefined ? 0 : fractionToMs(m[3]);
  } else {
    const h = input.match(HMSS);
    if (!h) {
      throw new Error(
        `CutIDE: invalid timestamp "${input}"; use m:ss, m:ss.fraction or h:mm:ss.fraction`
      );
    }
    const hours = Number(h[1]);
    minutes = Number(h[2]);
    seconds = Number(h[3]);
    requireRange(minutes, 0, 59, 'minutes');
    requireRange(seconds, 0, 59, 'seconds');
    fractionMs = h[4] === undefined ? 0 : fractionToMs(h[4]);
    minutes += hours * SECONDS_PER_MINUTE;
  }

  const totalMs = minutes * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND + seconds * MILLISECONDS_PER_SECOND + fractionMs;
  return us(totalMs * 1000);
}

/**
 * Format microseconds as MM:SS.ms with three fractional digits and
 * unbounded minutes.
 */
export function formatTime(usValue: Us): string {
  const totalMs = usValue / 1000;
  const minutes = Math.floor(totalMs / (SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND));
  const seconds = Math.floor((totalMs % (SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND)) / MILLISECONDS_PER_SECOND);
  const ms = Math.round(totalMs % MILLISECONDS_PER_SECOND);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(FRACTION_DIGITS, '0')}`;
}
