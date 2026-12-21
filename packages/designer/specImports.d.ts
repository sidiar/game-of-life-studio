// `"types": []` (tsconfig.json) leaves this package without `@types/node`, so a test cannot
// `readFileSync` a spec off disk. The one test that pins the outcome vocabulary to
// `failure-modes.md` reads it through Vite's `?raw` import instead, via the `@specs` alias in
// vitest.config.ts. The pattern names that one file, so no other `?raw` import typechecks by
// accident. Kept outside `src/` so the coverage `include` never counts a declaration file.
declare module '*failure-modes.md?raw' {
  const content: string;
  export default content;
}
