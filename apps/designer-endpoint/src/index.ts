import { createCannedDesigner } from './cannedDesigner';
import { parseAllowedOrigins } from './cors';
import type { Env } from './env';
import { handleRequest } from './handleRequest';

/**
 * The composition root (RFC-009 Decision 2): it builds the pipeline's dependencies from `env` per
 * request and holds no logic, no module state and no singleton of its own.
 */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, {
      allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS),
      designer: createCannedDesigner(),
    });
  },
};
