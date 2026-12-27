// Writes `wrangler.measure.jsonc` (gitignored) beside `wrangler.jsonc`: the development
// configuration with its limits raised for a CPU measurement run and `main` set to the measurement's
// entry, `measure/entry.ts` (the committed pipeline with a recorded provider answer under the SDK,
// so the run makes no paid call), and nothing else changed (Story 8.3, FD12; Story 8.4, FD14).
// Operator-run only. The run sends 60 requests a minute from one address and
// several hundred from one visitor id (676 in Story 8.3's run), so at the committed limits it would
// measure refusals in place of the allowed path. Each body's deploy is then
//
//   npx wrangler deploy --config wrangler.measure.jsonc --env=""
//
// and the run ENDS with `npm run deploy:dev`, the committed configuration, whatever the figures
// (the restore is not optional: development is never left on raised limits or on this entry).
//
//   npx tsx scripts/measurementConfig.ts

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseJsonc, readRepoFile } from '../test/readConfig';

const MAIN = 'measure/entry.ts';

/** The raised values, recorded in the story beside the figures. */
const RAISED = {
  vars: {
    VISITOR_LIMIT_10_MIN: '100000',
    VISITOR_LIMIT_DAY: '100000',
    DAILY_CAP_USD: '1000',
    MONTHLY_CAP_USD: '1000',
  },
  ipThrottleLimit: 100_000,
} as const;

interface Config {
  vars: Record<string, unknown>;
  ratelimits: { name: string; simple: { limit: number; period: number } }[];
  [key: string]: unknown;
}

const config = parseJsonc(readRepoFile('apps/designer-endpoint/wrangler.jsonc')) as Config;
const raised: Config = {
  ...config,
  main: MAIN,
  vars: { ...config.vars, ...RAISED.vars },
  ratelimits: config.ratelimits.map((binding) =>
    binding.name === 'IP_THROTTLE'
      ? { ...binding, simple: { ...binding.simple, limit: RAISED.ipThrottleLimit } }
      : binding,
  ),
};
const target = fileURLToPath(new URL('../wrangler.measure.jsonc', import.meta.url));
writeFileSync(target, `${JSON.stringify(raised, null, 2)}\n`);
console.log(JSON.stringify({ wrote: 'wrangler.measure.jsonc', main: MAIN, raised: RAISED }));
