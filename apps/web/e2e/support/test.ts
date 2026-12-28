import { test as base } from '@playwright/test';
import { routeDesigner } from './designerRoute';

export { expect } from '@playwright/test';

/**
 * Playwright's `test`, with a designer endpoint that is up. Every spec imports `test` and `expect`
 * from here: every e2e build has an endpoint, the Library and the Editor ask it for its status when
 * they open, and an unrouted request to a host that cannot resolve is a console error in Chromium,
 * which trips the zero-console-error assertions. An automatic fixture rather than a `beforeEach`,
 * which a new spec would forget.
 *
 * It answers `status()` only: a request no spec scripted still throws, and fails its test. A spec
 * with a script of its own calls `routeDesigner(page, script)` again; Playwright asks the route
 * registered last first, so that one wins.
 */
export const test = base.extend<{ defaultDesignerRoute: void }>({
  defaultDesignerRoute: [
    async ({ page }, use) => {
      await routeDesigner(page, { statusFallback: { status: 'available' } });
      await use();
    },
    { auto: true },
  ],
});
