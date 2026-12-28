#!/usr/bin/env node
// Fails CI when the release's designer endpoint is set to a value the app would refuse (RFC-009
// Decision 3; owner decision 2026-12-28, Story 8.6's review).
//
// In the browser a malformed value means "not configured", so a typo in the repository variable
// gives a green `v*` tag whose ✨ features are off, and nothing tells "unset" from "set and
// refused". Here it can be told: unset or empty passes (a fork, or before the feature ships),
// anything else must be an address the app accepts.
//
// Stricter than the app on one point. `parseEndpoint` accepts `http://localhost` for development;
// in a release it would send each visitor's text and token to their own machine, so only `https:`
// passes.
//
// Reads DESIGNER_ENDPOINT, the repository variable's name, not the NEXT_PUBLIC_* one: a developer's
// localhost endpoint in the shell is legitimate and must not turn `npm run ci:dev` red.
//
// The rules are the app's own module, imported (Node 24 strips the types), so they cannot drift.
import { parseEndpoint } from '../apps/web/lib/designerEndpoint.ts';

/** Why a release may not use this value, or `null` when it may. */
function refusal(raw) {
  if (raw === undefined || raw === '') return null;
  const origin = parseEndpoint(raw);
  if (origin === null) {
    return 'the app refuses it, so the release would ship with the ✨ features off';
  }
  if (!origin.startsWith('https://')) return 'a release needs https:, and this is a local address';
  return null;
}

// Probed on every run: with the variable unset, which is the usual case, a check that stopped
// refusing would stay green for ever.
const MUST_PASS = [undefined, '', 'https://x.example', 'https://x.example/', ' https://x.example '];
const MUST_FAIL = [
  '   ',
  'nonsense',
  'x.example',
  'http://x.example',
  'https://x.example/v1/design',
  'https://x.example?a=1',
  'https://u:p@x.example',
  'http://localhost:8787',
  'http://localhost.evil.example',
];
const broken = [
  ...MUST_PASS.filter((raw) => refusal(raw) !== null).map((raw) => ['refused', raw]),
  ...MUST_FAIL.filter((raw) => refusal(raw) === null).map((raw) => ['accepted', raw]),
];
if (broken.length > 0) {
  console.error('\n✗ the designer endpoint check is itself wrong:\n');
  for (const [verdict, raw] of broken) console.error(`  - ${verdict} ${JSON.stringify(raw)}`);
  process.exit(1);
}

const raw = process.env.DESIGNER_ENDPOINT;
const reason = refusal(raw);
if (reason !== null) {
  // The value is not repeated: a mistaken one may hold credentials.
  console.error(`\n✗ DESIGNER_ENDPOINT is set, but ${reason}.\n`);
  console.error('It must be an https: origin with nothing after the host, or not be set at all.\n');
  process.exit(1);
}

console.log(
  `✓ DESIGNER_ENDPOINT is ${raw ? 'an address a release can use' : 'not set: the designer is not configured'} ` +
    `(${MUST_FAIL.length} bad values refused, ${MUST_PASS.length} good ones accepted).`,
);
