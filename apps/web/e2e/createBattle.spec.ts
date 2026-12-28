import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { CURRENT_FORMAT_VERSION } from '@gol/domain';
import { STORAGE_KEYS } from '@gol/persistence';
import { createMockWorkspace } from '@gol/test-utils';

// Story 7.4 (FD6): a fresh context now loads the default preset on its first seeding page. The
// empty-state CTA test needs a genuinely empty workspace, so this forces the silent FR-1.5
// fallback: a 200 whose body is not a manifest fails the loader's parse. Never `route.abort()` or a
// 404 — Chromium logs "Failed to load resource" as a console error, which trips the zero-console-
// error assertions. A file-local copy, per the house convention for e2e helpers (see
// settings.spec.ts's `seedWorkspace`). Stamped (seeded) contexts never fetch, so the route is inert
// for them.
async function forcePresetFallback(page: Page) {
  await page.route('**/workspaces/index.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
}

// Copied from e2e/battleRoute.spec.ts / e2e/deleteBattle.spec.ts rather than shared through a new
// module — the story's file list scopes this story to one new spec file. Keep the three in sync
// if any changes; e2e/ is exempt from the @gol/test-utils import boundary (eslint.config.mjs).
function buildSeedPayload() {
  const { battles, organisms } = createMockWorkspace();
  const battlesRecord: Record<string, unknown> = Object.fromEntries(battles.map((b) => [b.id, b]));
  const organismsRecord = Object.fromEntries(organisms.map((o) => [o.id, o]));

  return JSON.parse(JSON.stringify({ battles: battlesRecord, organisms: organismsRecord })) as {
    battles: unknown;
    organisms: unknown;
  };
}

async function seedWorkspace(page: Page) {
  const payload = buildSeedPayload();

  await page.addInitScript(
    ([keys, formatVersion, data]) => {
      // Stamp gol:schema so isFreshWorkspace() is false and the default seed does not append
      // Conway's Classic to the roster mid-test.
      localStorage.setItem(
        (keys as Record<string, string>).schema,
        JSON.stringify({ formatVersion }),
      );
      localStorage.setItem(
        (keys as Record<string, string>).battles,
        JSON.stringify((data as { battles: unknown }).battles),
      );
      localStorage.setItem(
        (keys as Record<string, string>).organisms,
        JSON.stringify((data as { organisms: unknown }).organisms),
      );
    },
    [STORAGE_KEYS, CURRENT_FORMAT_VERSION, payload] as const,
  );
}

// AC3 — the proof jsdom cannot give: this runs against the served PRODUCTION static export
// (playwright.config.ts), so the AR-45 dev fixtures are absent and any battles.save() call this
// story does not make would show up as a real localStorage write.
test.describe('create new battle (Story 2.2)', () => {
  test('the Gallery toolbar CTA opens /battle/new, and leaving without saving persists nothing (AC1, AC3, AC4)', async ({
    page,
  }) => {
    await seedWorkspace(page);
    await page.goto('/');
    await expect(page.getByRole('article')).toHaveCount(2);

    const battlesBefore = await page.evaluate(
      (key) => localStorage.getItem(key),
      STORAGE_KEYS.battles,
    );

    await page.getByRole('link', { name: '+ Create New Battle' }).click();

    await expect(page).toHaveURL('/battle/new');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Untitled Battle');
    // AC3's negative half, proven from inside the create route itself: nothing this story does
    // ever calls battles.save(), so no record should exist even before the user leaves.
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.battles)).toBe(
      battlesBefore,
    );

    // AC3: leave without saving — now through the app's OWN affordance, not the browser's. Story
    // 2.16 shipped the sidebar footer this comment used to wait on, so this leaves the way a user
    // does. The draft is untouched, therefore clean, therefore no confirmation appears (that
    // branch is Story 2.16's own spec) — and it must still write nothing on the way out.
    await page.getByRole('button', { name: 'Back to Battles' }).click();

    await expect(page).toHaveURL('/');
    await expect(page.getByRole('article')).toHaveCount(2);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.battles)).toBe(
      battlesBefore,
    );
  });

  // AC2's end-to-end half: the EMPTY-STATE CTA, not the toolbar CTA, reached from a genuinely
  // empty workspace — no seedWorkspace() call: a fresh Playwright context has no localStorage, a
  // production build seeds no mock fixtures, and forcePresetFallback keeps the Story 7.4 preset out.
  test('the empty-state CTA opens /battle/new from a genuinely empty workspace (AC2)', async ({
    page,
  }) => {
    await forcePresetFallback(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 2, name: 'No Battles Yet' })).toBeVisible();

    await page.getByRole('link', { name: 'Create Your First Battle' }).click();

    await expect(page).toHaveURL('/battle/new');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Untitled Battle');
    // AC3 on THIS path too, not just the seeded one above: the empty workspace is where a
    // "helpfully create the record on open" regression would be least visible, because there is
    // no existing battle count to notice it changing.
    expect(
      await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.battles),
    ).toBeNull();
  });
});
