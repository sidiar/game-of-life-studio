import { describe, expect, it } from 'vitest';
import { DESIGN_PATH, STATUS_PATH } from './routes';

// Literals on purpose. Both sides read these constants, so a changed path keeps every other test
// green, while the site and the Worker deploy separately: one already live would call, or serve, the
// old path.
describe('the endpoint’s routes are a deployed contract (RFC-009 Decision 1)', () => {
  it('pins both paths', () => {
    expect({ DESIGN_PATH, STATUS_PATH }).toEqual({
      DESIGN_PATH: '/v1/design',
      STATUS_PATH: '/v1/status',
    });
  });
});
