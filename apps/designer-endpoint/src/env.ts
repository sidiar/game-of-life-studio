/**
 * The Worker's bindings, by hand rather than generated: Story 8.2 has one variable and no binding.
 * Optional, because a deploy without it must refuse every origin rather than fail to start
 * (`parseAllowedOrigins`). Story 8.3 adds the ledger's Durable Object and the caps' variables.
 */
export interface Env {
  ALLOWED_ORIGINS?: string;
}
