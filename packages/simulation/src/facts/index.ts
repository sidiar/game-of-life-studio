// The entry of `@gol/simulation/facts`, a subpath of its own so the runner stays out of first-load
// JS by structure: routes import the main barrel statically, and this package does not declare
// `"sideEffects": false`, so a runner exported there would depend on the bundler's tree shaking.
// `apps/web` reaches this entry with `import()` only, `@gol/designer`'s source not at all (both
// lint-enforced), and the main barrel never re-exports from it. Types, `canonicalFactValue` and the
// active step are on the main barrel.
export { createBehaviourRun } from './behaviourRun';
export { createFactMeasurement } from './factMeasurement';
export { checkRules } from './ruleChecks';
export { createSoup } from './soup';
