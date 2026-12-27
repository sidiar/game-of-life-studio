// The Worker's limits (RFC-009 Decision 1's settings table): two spend caps and two per-visitor
// limits, each a `vars` entry of `wrangler.jsonc`. The IP throttle is the `IP_THROTTLE` binding's
// own configuration and is not read here.

export interface Limits {
  monthlyCapMicroUsd: number;
  dailyCapMicroUsd: number;
  visitorLimit10Min: number;
  visitorLimitDay: number;
}

/**
 * `unknown`, not `string | undefined`: a `vars` entry can be any JSON value, and a value that is
 * not what it should be must fail closed inside the handler, not throw outside it (Story 8.2).
 */
export interface LimitsEnv {
  MONTHLY_CAP_USD?: unknown;
  DAILY_CAP_USD?: unknown;
  VISITOR_LIMIT_10_MIN?: unknown;
  VISITOR_LIMIT_DAY?: unknown;
}

const USD = /^(\d{1,6})(?:\.(\d{1,6}))?$/;
const COUNT = /^[1-9]\d{0,5}$/;

/**
 * Read all four, or none: `null` when any one is missing or unreadable, and `null` refuses every
 * design request as `unavailable` (Decision L.5: fail closed). So the operator's off switch is any
 * invalid value (`"off"`). No default lives in code: a default in code is a limit that survives a
 * deleted variable. Nothing is cross-checked: a daily cap above the monthly one is harmless, the
 * monthly one governs.
 */
export function parseLimits(env: LimitsEnv): Limits | null {
  const monthlyCapMicroUsd = parseUsd(env.MONTHLY_CAP_USD);
  const dailyCapMicroUsd = parseUsd(env.DAILY_CAP_USD);
  const visitorLimit10Min = parseCount(env.VISITOR_LIMIT_10_MIN);
  const visitorLimitDay = parseCount(env.VISITOR_LIMIT_DAY);
  if (
    monthlyCapMicroUsd === null ||
    dailyCapMicroUsd === null ||
    visitorLimit10Min === null ||
    visitorLimitDay === null
  ) {
    return null;
  }
  return { monthlyCapMicroUsd, dailyCapMicroUsd, visitorLimit10Min, visitorLimitDay };
}

/**
 * A JSON number is read as its own spelling (`5` as `"5"`, `0.5` as `"0.5"`), so the same grammar
 * applies to both; a number JavaScript prints with an exponent fails it.
 */
function spelling(raw: unknown): string | null {
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number') return String(raw);
  return null;
}

/**
 * USD to integer micro-USD from the string's DIGITS, never through a float: `"0.50"` is 500,000
 * exactly, where `0.5 * 1e6` happens to be exact and `0.29 * 1e6` is 289,999.99999999997. Above
 * zero: a zero cap is not a cap but an off switch, and the off switch is an invalid value.
 */
function parseUsd(raw: unknown): number | null {
  const text = spelling(raw);
  const match = text === null ? null : USD.exec(text);
  if (match === null) return null;
  const [, whole = '', fraction = ''] = match;
  const micro = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0'));
  return micro > 0 ? micro : null;
}

function parseCount(raw: unknown): number | null {
  const text = spelling(raw);
  return text !== null && COUNT.test(text) ? Number(text) : null;
}
