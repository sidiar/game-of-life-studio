// Sends Story 8.2's CPU-time bodies (test/capBodies.ts) to a deployed Worker, sequentially, so the
// platform's own CPU figure can be read from `wrangler tail --format json` running beside it (AC5,
// FD14). A Worker cannot time itself: its clocks do not advance during CPU work. Operator-run
// only, against the development Worker; never part of `ci`, a test or a workflow. Stories 8.3 and
// 8.4 send the same bodies with it when they re-run the full measurement after adding work to the
// same 10 ms budget. This script only sends one body per invocation: the fresh deploy per body, the
// stop rule and the closing `script-settings` re-read are the operator's steps (FD14 in Story 8.2's
// file). Story 8.15 sends the three `describe` bodies and `small` only: it added work to that type
// alone (owner decision 2026-12-24, Story 8.2's fourth review). Story 8.18 sends `refine-plain`,
// `refine-worst`, `describe-repair` (the schema-repair path) and `small`.
//
//   npx tsx scripts/sendCapBodies.ts <worker-url> <body> <count> [delay-ms]
//   body: A | B | C | D | describe-plain | describe-worst | repair-worst | describe-repair
//         | refine-plain | refine-worst | small | over
//
// D is A with an own `__proto__` key on every object the check walks, which `checkRequestShape`
// deletes in place. Owner decision 2026-12-24 (Story 8.2's third review): D is measured with the
// other bodies in every full re-measurement (Stories 8.3 and 8.4 name it in their CPU criteria).
//
// `delay-ms` paces the requests: measured in Story 8.2, `wrangler tail` delivered only the first
// ~12 events of 50 back-to-back requests and dropped the rest silently, so the run is paced.
//
// A and D are `explain` (Story 8.12): their figures are those of the whole path, the prompt built from
// ~98 KB and `validateExplainOutput` over the largest answer included. Before it, their type was not
// served, and what Stories 8.3 and 8.4 timed for them was a request answered early.
//
// Each request carries an `X-Probe: <body>-<i>` header, which the Worker does not read and the tail
// event shows, so each event can be attributed to its body (a header since Story 8.4: a query string
// on this route is refused, because a stored log line carries the full URL). Prints the count of
// each status, the count of each 200 answer's `outcome`, and the indices `i` whose answer was not a 200
// with the outcome `ok`, which every body but `over` must have (Story 8.4's FD14, Story 8.12's FD13).
// So a limit reached during a run is seen, not measured as if it were the allowed path. It reads
// that one field and never prints a body.

import {
  describePlain,
  describeRepair,
  describeWorst,
  namesFull,
  nodeDenseExplain,
  nodeDenseWithProto,
  overCapText,
  refinePlain,
  refineWorst,
  repairWorst,
  smallNames,
  stringHeavy,
} from '../test/capBodies';

const BODIES: Record<string, () => string> = {
  A: () => JSON.stringify(nodeDenseExplain()),
  B: () => JSON.stringify(namesFull()),
  C: () => JSON.stringify(stringHeavy()),
  D: () => JSON.stringify(nodeDenseWithProto()),
  'describe-plain': () => JSON.stringify(describePlain()),
  'describe-worst': () => JSON.stringify(describeWorst()),
  'repair-worst': () => JSON.stringify(repairWorst()),
  'describe-repair': () => JSON.stringify(describeRepair()),
  'refine-plain': () => JSON.stringify(refinePlain()),
  'refine-worst': () => JSON.stringify(refineWorst()),
  small: () => JSON.stringify(smallNames()),
  over: overCapText,
};

const [url, name, countText, delayText = '0'] = process.argv.slice(2);
// An own key only: `toString` or `constructor` is not a body.
const make = name !== undefined && Object.hasOwn(BODIES, name) ? BODIES[name] : undefined;
const count = Number(countText);
const delayMs = Number(delayText);
if (url === undefined || make === undefined || !Number.isInteger(count) || count < 1) {
  const names = Object.keys(BODIES).join('|');
  console.error(`usage: sendCapBodies.ts <worker-url> <${names}> <count> [delay-ms]`);
  process.exit(1);
}

const body = make();
const statuses = new Map<number, number>();
const outcomes = new Map<string, number>();
/** `over` has none: every one of its answers is a 413. */
const expected = name === 'over' ? null : 'ok';
const unexpected: number[] = [];
for (let i = 0; i < count; i++) {
  if (i > 0 && delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  const response = await fetch(`${url}/v1/design`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Probe': `${name}-${i}` },
    body,
  });
  statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
  if (response.status === 200) {
    const outcome = outcomeOf(await response.text());
    outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    if (outcome !== expected) unexpected.push(i);
  } else {
    // A body that must be answered with an outcome was not: as unexpected as a wrong outcome.
    if (expected !== null) unexpected.push(i);
    await response.arrayBuffer();
  }
}
console.log(
  JSON.stringify({
    body: name,
    bytes: new TextEncoder().encode(body).byteLength,
    statuses: Object.fromEntries(statuses),
    outcomes: Object.fromEntries(outcomes),
    expected,
    unexpected,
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
