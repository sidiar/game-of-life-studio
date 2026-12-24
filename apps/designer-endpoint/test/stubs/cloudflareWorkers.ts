// `cloudflare:workers` exists only in the Workers runtime. The node suite loads `src/index.ts`,
// which imports the Durable Object class, through this alias (vitest.config.ts); the runtime suite
// exercises the real class.
export abstract class DurableObject<Env = unknown> {
  constructor(
    protected ctx: unknown,
    protected env: Env,
  ) {}
}
