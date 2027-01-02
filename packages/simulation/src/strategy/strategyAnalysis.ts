// The entry of `@gol/simulation/analysis`, a subpath of its own like `@gol/simulation/facts`: this
// constant reaches all three phases, and an `export const` of that shape on the main barrel put them
// in the first-load JS of three routes (Story 8.9). `apps/web` loads it with `import()` only,
// `@gol/designer`'s source not at all, and no other module of this package imports it statically
// (lint-enforced; an `import()` of it from inside this package is not, see `deferred-work.md`).
import type { StrategyAnalysis } from '../facts/types';
import { threePhaseAnalysis } from './threePhaseAnalysis';

/** The active strategy's companion. Must name the same strategy as `activeStrategy` does. */
export const activeStrategyAnalysis: StrategyAnalysis = threePhaseAnalysis;

// The step the fact runner is handed, here and not on the main barrel: once `apps/web` used it, its
// re-export there kept all three phases in the first-load JS of three routes, even with the app
// loading it from this entry (+1.3 to +1.7 KB gzipped, measured after Story 8.17).
export { createActiveFactRunStep } from './factRunStep';
