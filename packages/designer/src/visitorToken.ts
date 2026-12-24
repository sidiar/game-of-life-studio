import { z } from 'zod';

/**
 * The browser-minted visitor token every request carries (`crypto.randomUUID()`, RFC-009
 * Decision 2), a UUID v4. Exported on its own, not only inside the request schemas, because the
 * endpoint checks it on its own, BEFORE the rest of the request: a missing or malformed token is
 * answered `rate_limited` before any model call (RFC-009 Decision 1), and if the token were
 * reachable only through `DesignerRequestSchema` a bad token would be indistinguishable from a
 * malformed body. (Since Story 8.2 the endpoint checks the rest for structure only; the full
 * `DesignerRequestSchema` parse is the client's, RFC-009 Decision 4.)
 */
export const VisitorTokenSchema = z.uuidv4();
export type VisitorToken = z.infer<typeof VisitorTokenSchema>;
