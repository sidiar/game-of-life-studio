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
// in a release a local address would send each visitor's text and token to their own machine, so
// only `https:` passes, and not to this machine's own names either (`https://localhost`, a loopback
// address).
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
  if (isLoopback(new URL(origin).hostname)) {
    return "it names the visitor's own machine, not an endpoint";
  }
  return null;
}

/** `localhost` and its subdomains, 127.0.0.0/8, the unspecified address and IPv6 loopback. */
function isLoopback(hostname) {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    /^127(\.\d+){3}$/.test(hostname) ||
    hostname === '0.0.0.0' ||
    hostname === '[::1]'
  );
}

// Probed on every run: with the variable unset, which is the usual case, a check that stopped
// refusing would stay green for ever.
const MUST_PASS = [
  undefined,
  '',
  'https://x.example',
  'https://x.example/',
  ' https://x.example ',
  // Not this machine: only the host itself is compared, never a prefix of it.
  'https://localhost.x.example',
];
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
  'https://localhost',
  'https://localhost:8787',
  'https://dev.localhost',
  'https://127.0.0.1',
  'https://[::1]:8787',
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
