/**
 * The endpoint every e2e build is compiled with (`playwright.config.ts`'s `webServer.env`).
 * `.invalid` never resolves (RFC 2606), so a request no route answers cannot reach anything. A module
 * of its own so that the Playwright config does not load the fakes with it.
 */
export const E2E_DESIGNER_ENDPOINT = 'https://designer.e2e.invalid';
