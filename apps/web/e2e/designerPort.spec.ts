import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { DESIGN_PATH, STATUS_PATH } from '@gol/designer';
import { CONWAYS_CLASSIC, CURRENT_FORMAT_VERSION } from '@gol/domain';
import { STORAGE_KEYS } from '@gol/persistence';
import { createMockWorkspace, MOCK_BATTLE_IDS } from '@gol/test-utils';
import { E2E_DESIGNER_ENDPOINT } from './support/designerEndpoint';
import { routeDesigner } from './support/designerRoute';

/**
 * Story 8.6: the injected designer port, in a build that HAS an endpoint. No component calls the
 * port yet, so this proves two things only: a page that holds the port asks it nothing on load
 * (Decision L.1), and `routeDesigner`, which later stories' specs depend on, answers a cross-origin
 * request in every browser project.
 *
 * ⚠️ If the first assertion of the load tests fails locally, a server is still running on port 4173
 * from a build without the endpoint: `reuseExistingServer` picks it up. Stop it and run again.
 */

async function seedWorkspace(page: Page) {
  const { battles, organisms } = createMockWorkspace();
  const entries = {
    [STORAGE_KEYS.schema]: JSON.stringify({ formatVersion: CURRENT_FORMAT_VERSION }),
    [STORAGE_KEYS.battles]: JSON.stringify(Object.fromEntries(battles.map((b) => [b.id, b]))),
    [STORAGE_KEYS.organisms]: JSON.stringify(
      Object.fromEntries([...organisms, CONWAYS_CLASSIC].map((o) => [o.id, o])),
    ),
  };
  await page.addInitScript((raw) => {
    for (const [key, value] of Object.entries(raw)) localStorage.setItem(key, value);
  }, entries);
}

/**
 * A string only the HTTP client's chunk holds: one of its diagnostic causes, which no first-load
 * module names. `apps/web/lib/designer/httpDesigner.ts`, `DesignerDiagnosticCause`.
 */
const CLIENT_MARKER = 'refused_request';

/** Whether any script this page loaded holds `text`. A lazy chunk is a script once it is loaded. */
function loadedScriptsHold(page: Page, text: string): Promise<boolean> {
  return page.evaluate(async (needle) => {
    const sources = [...document.scripts].map((script) => script.src).filter((src) => src !== '');
    const texts = await Promise.all(sources.map(async (src) => (await fetch(src)).text()));
    return texts.some((source) => source.includes(needle));
  }, text);
}

test.describe('the designer port on load (Story 8.6)', () => {
  // The control of the "was not loaded" assertions below. They look for a string and expect not to
  // find it, so a renamed cause, or a minifier that stops emitting it verbatim, would leave them
  // green on a build that loads the client with the page.
  test('the export holds the HTTP client, in a chunk of its own', () => {
    const chunks = path.join(__dirname, '..', 'out', '_next', 'static', 'chunks');
    const holders = readdirSync(chunks, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.js'))
      .filter((file) => readFileSync(path.join(chunks, file), 'utf8').includes(CLIENT_MARKER));
    expect(holders, `no chunk of out/ holds "${CLIENT_MARKER}"`).not.toEqual([]);
  });

  for (const { path, ready } of [
    {
      path: '/organisms',
      ready: (page: Page) => page.getByText("Conway's Classic", { exact: true }),
    },
    {
      path: '/battle/new',
      ready: (page: Page) => page.getByRole('region', { name: 'Battle statistics' }),
    },
    {
      path: `/battle?id=${MOCK_BATTLE_IDS.battleA}`,
      ready: (page: Page) => page.getByRole('region', { name: 'Battle statistics' }),
    },
  ]) {
    test(`${path.split('?')[0]} loads with no designer request and no visitor token`, async ({
      page,
    }) => {
      const requests: string[] = [];
      page.on('request', (request) => {
        if (request.url().startsWith(E2E_DESIGNER_ENDPOINT)) requests.push(request.url());
      });
      await seedWorkspace(page);
      const fake = await routeDesigner(page, {});

      await page.goto(path);
      await expect(ready(page)).toBeVisible();

      // Without this the two assertions below would pass on a build that has no port to call.
      expect(
        await loadedScriptsHold(page, E2E_DESIGNER_ENDPOINT),
        'the served build has no designer endpoint',
      ).toBe(true);
      await page.waitForLoadState('networkidle');
      // The client stays out of the page until a method is called (AC8, AR-3): imported by a
      // first-load module, it would put this string here. The contract's schemas alone would not;
      // for those the bundle gate is the only check (`designerFactory.ts`'s `import type` note).
      expect(
        await loadedScriptsHold(page, CLIENT_MARKER),
        'the HTTP client was loaded with the page',
      ).toBe(false);
      expect(requests).toEqual([]);
      expect(fake.calls).toEqual([]);
      expect(
        await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.visitor),
      ).toBeNull();
    });
  }
});

test('routeDesigner answers a cross-origin request from its script (Story 8.6)', async ({
  page,
}) => {
  const names = { names: ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'] };
  const input = {
    deadlineMs: 15_000,
    organism: { name: '', rules: [] },
    libraryNames: [],
    exclude: [],
  };
  await seedWorkspace(page);
  const fake = await routeDesigner(page, {
    status: [{ status: 'available' }],
    suggestNames: [{ outcome: 'ok', result: names }, { outcome: 'off_topic' }],
  });
  await page.goto('/organisms');

  // The same call shapes as the HTTP client's: the JSON content type is what makes the browser send
  // a preflight for the POST.
  const answers = await page.evaluate(
    async ({ status, design, body }) => {
      const post = async () => {
        const response = await fetch(design, {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        return [response.status, await response.json()] as unknown;
      };
      const statusResponse = await fetch(status, { credentials: 'omit' });
      return [await statusResponse.json(), await post(), await post()] as unknown[];
    },
    {
      status: `${E2E_DESIGNER_ENDPOINT}${STATUS_PATH}`,
      design: `${E2E_DESIGNER_ENDPOINT}${DESIGN_PATH}`,
      body: JSON.stringify({
        ...input,
        type: 'names',
        visitor: '3f2b8c1e-9d4a-4b6f-8a7c-1e2d3c4b5a69',
      }),
    },
  );

  expect(answers).toEqual([
    { status: 'available' },
    [200, { outcome: 'ok', result: names }],
    [200, { outcome: 'off_topic' }],
  ]);
  expect(fake.calls.map(({ method, request }) => ({ method, request }))).toEqual([
    { method: 'status', request: undefined },
    { method: 'suggestNames', request: input },
    { method: 'suggestNames', request: input },
  ]);
});
