// Sends Story 8.2's CPU-time bodies (test/capBodies.ts) to a deployed Worker, sequentially, so the
// platform's own CPU figure can be read from `wrangler tail --format json` running beside it (AC5,
// FD14). A Worker cannot time itself: its clocks do not advance during CPU work. Operator-run
// only, against the development Worker; never part of `ci`, a test or a workflow. Stories 8.3 and
// 8.4 send the same bodies with it when they re-run the full measurement after adding work to the
// same 10 ms budget. This script only sends one body per invocation: the fresh deploy per body, the
// stop rule and the closing `script-settings` re-read are the operator's steps (FD14 in Story 8.2's
// file). Story 8.15 measures only `validateDescribeOutput` on a 50-rule output (owner decision
// 2026-12-24, Story 8.2's fourth review).
//
//   npx tsx scripts/sendCapBodies.ts <worker-url> <body> <count> [delay-ms]
//   body: A | B | C | D | small | over
//
// D is A with an own `__proto__` key on every object the check walks, which `checkRequestShape`
// deletes in place. Owner decision 2026-12-24 (Story 8.2's third review): D is measured with the
// other bodies in every full re-measurement (Stories 8.3 and 8.4 name it in their CPU criteria).
//
// `delay-ms` paces the requests: measured in Story 8.2, `wrangler tail` delivered only the first
// ~12 events of 50 back-to-back requests and dropped the rest silently, so the run is paced.
//
// Each request carries `?probe=<body>&n=<i>`, which the router ignores (it matches the path only)
// and the tail event's URL shows, so each event can be attributed to its body. Prints the count of
// each status and, from Story 8.3, the count of each 200 answer's `outcome` and the indices `n` whose
// 200 was not `ok`: a run counts only if every 200 is `ok` (the allowed path, Story 8.3's FD12), so a
// limit reached during a run is seen, not measured as if it were the allowed path. It reads that
// one field and never prints a body.

import {
  namesFull,
  nodeDenseExplain,
  nodeDenseWithProto,
  overCapText,
  smallNames,
  stringHeavy,
} from '../test/capBodies';

const BODIES: Record<string, () => string> = {
  A: () => JSON.stringify(nodeDenseExplain()),
  B: () => JSON.stringify(namesFull()),
  C: () => JSON.stringify(stringHeavy()),
  D: () => JSON.stringify(nodeDenseWithProto()),
  small: () => JSON.stringify(smallNames()),
  over: overCapText,
};

const [url, name, countText, delayText = '0'] = process.argv.slice(2);
// An own key only: `toString` or `constructor` is not a body.
const make = name !== undefined && Object.hasOwn(BODIES, name) ? BODIES[name] : undefined;
const count = Number(countText);
const delayMs = Number(delayText);
if (url === undefined || make === undefined || !Number.isInteger(count) || count < 1) {
  console.error('usage: sendCapBodies.ts <worker-url> <A|B|C|D|small|over> <count> [delay-ms]');
  process.exit(1);
}

const body = make();
const statuses = new Map<number, number>();
const outcomes = new Map<string, number>();
const notOk: number[] = [];
for (let i = 0; i < count; i++) {
  if (i > 0 && delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  const response = await fetch(`${url}/v1/design?probe=${name}&n=${i}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
  if (response.status === 200) {
    const outcome = outcomeOf(await response.text());
    outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    if (outcome !== 'ok') notOk.push(i);
  } else {
    await response.arrayBuffer();
  }
}
console.log(
  JSON.stringify({
    body: name,
    bytes: new TextEncoder().encode(body).byteLength,
    statuses: Object.fromEntries(statuses),
    outcomes: Object.fromEntries(outcomes),
    notOk,
  }),
);

/** The `outcome` field only; anything unreadable is counted as such, never printed. */
function outcomeOf(text: string): string {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && 'outcome' in parsed) {
      const { outcome } = parsed;
      if (typeof outcome === 'string') return outcome;
    }
  } catch {
    // Fall through.
  }
  return '<unreadable>';
}
