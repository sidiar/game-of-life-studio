import { z } from 'zod';

/**
 * The browser-minted visitor token every request carries (`crypto.randomUUID()`, RFC-009
 * Decision 2), a UUID v4. Exported on its own, not only inside the request schemas, because the
 * endpoint checks it BEFORE the full parse: a missing or malformed token is answered
 * `rate_limited` before any model call (RFC-009 Decision 1), and if the token were reachable only
 * through `DesignerRequestSchema` a bad token would be indistinguishable from a malformed body.
 */
export const VisitorTokenSchema = z.uuidv4();
export type VisitorToken = z.infer<typeof VisitorTokenSchema>;
