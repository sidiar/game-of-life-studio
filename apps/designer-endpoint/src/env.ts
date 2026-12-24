/**
 * The Worker's bindings, by hand rather than generated: Story 8.2 has two variables and no binding.
 * Optional, because a deploy without them must refuse every origin rather than fail to start
 * (`parseOriginPolicy`); with the development switch on, an empty list still allows localhost. Story 8.3 adds the ledger's Durable Object and the caps' variables.
 */
export interface Env {
  ALLOWED_ORIGINS?: string;
  /** Development only (owner decision, Sidiar, 2026-12-24): `"true"` allows any localhost port. */
  ALLOW_ANY_LOCALHOST_PORT?: string;
}
