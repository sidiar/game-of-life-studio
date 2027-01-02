import type { Page } from '@playwright/test';
import { STORAGE_KEYS } from '@gol/persistence';
import { createSeedsOrganism, describeResultFrom, faithfulExplanation } from '@gol/test-utils';
import { routeDesigner } from './support/designerRoute';
import { test, expect } from './support/test';

const PROD = 'https://game-of-life-studio.com';
const COUNT_JS = 'https://gc.zgo.at/count.js';

// A stand-in for count.js: records the load it would count, and every later count() call.
const FAKE_COUNT_JS = `
  window.__gc = ['load:' + location.pathname];
  window.goatcounter = { count: function (v) { window.__gc.push(v.path); } };
`;

/** Serves the local static export under the production hostname, and fakes count.js. */
async function asProductionHost(page: Page, baseURL: string) {
  await page.route(`${PROD}/**`, async (route) => {
    const url = new URL(route.request().url());
    // Next aborts prefetches it no longer needs; fulfilling one of those throws "Fetch response
    // has been disposed", which is noise, not a failure of the page under test.
    try {
      const response = await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` });
      await route.fulfill({ response });
    } catch {
      // The request was aborted by the page.
    }
  });
  await page.route(COUNT_JS, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: FAKE_COUNT_JS }),
  );
}

test.describe('visit analytics (GoatCounter)', () => {
  test('off the production host, count.js is never requested', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('gc.zgo.at') || req.url().includes('goatcounter')) {
        requested.push(req.url());
      }
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Battle Gallery' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'About' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible();

    expect(requested).toEqual([]);
  });

  test('on the production host, the load and each client-side navigation are counted once', async ({
    page,
    baseURL,
  }) => {
    await asProductionHost(page, baseURL!);

    await page.goto(`${PROD}/`);
    await expect(page.locator(`script[src="${COUNT_JS}"]`)).toHaveAttribute(
      'data-goatcounter',
      'https://gols.goatcounter.com/count',
    );
    await expect
      .poll(() => page.evaluate(() => (window as { __gc?: string[] }).__gc))
      .toEqual(['load:/']);

    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible();
    await nav.getByRole('link', { name: 'Organisms' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Organism Library' })).toBeVisible();

    await expect
      .poll(() => page.evaluate(() => (window as { __gc?: string[] }).__gc))
      .toEqual(['load:/', '/about', '/organisms']);
  });

  test('a ✨ use and the result that was kept are counted, with no text of the user’s', async ({
    page,
    baseURL,
  }) => {
    await routeDesigner(page, {
      suggestNames: [
        { outcome: 'ok', result: { names: ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'] } },
      ],
      statusFallback: { status: 'available' },
    });
    await asProductionHost(page, baseURL!);
    // The whole argument of each event, where the shared fake keeps only the path.
    await page.route(COUNT_JS, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.__events = [];
          window.goatcounter = { count: (v) => { if (v.event) window.__events.push(v); } };`,
      }),
    );
    await page.goto(`${PROD}/battle/new`);
    await page.waitForFunction(() => '__events' in window);
    const create = page.getByRole('button', { name: '+ Create New Organism', exact: true });
    await expect(create).toBeEnabled();
    await create.click();
    const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
    await dialog.getByRole('button', { name: 'Suggest names', exact: true }).click();
    await dialog.getByRole('button', { name: 'Reef', exact: true }).click();
    await dialog.getByRole('button', { name: 'Fan', exact: true }).click();
    await expect(dialog.getByRole('textbox', { name: 'Organism Name' })).toHaveValue('Fan');

    expect(await page.evaluate(() => (window as { __events?: unknown[] }).__events)).toEqual([
      { path: 'ai/use/names', title: 'ai/use/names', event: true },
      { path: 'ai/kept/names', title: 'ai/kept/names', event: true },
    ]);
  });

  test('an explanation is counted once as used, and once as kept (Story 8.13)', async ({
    page,
    baseURL,
  }) => {
    await routeDesigner(
      page,
      { statusFallback: { status: 'available' } },
      { explain: (input) => ({ outcome: 'ok', result: faithfulExplanation(input) }) },
    );
    await asProductionHost(page, baseURL!);
    await page.route(COUNT_JS, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.__events = [];
          window.goatcounter = { count: (v) => { if (v.event) window.__events.push(v); } };`,
      }),
    );
    await page.route('**/workspaces/index.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
    await page.goto(`${PROD}/organisms`);
    await page.waitForFunction(() => '__events' in window);
    await page.getByRole('button', { name: "Edit Conway's Classic" }).click();
    const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
    const description = dialog.getByRole('textbox', { name: 'Description' });
    await description.fill('');
    await dialog.getByRole('button', { name: '✨ Explain this organism' }).first().click();
    const use = dialog.getByRole('button', { name: 'Use as description' });
    await use.click();
    await expect(description).not.toHaveValue('');
    // Emptied and taken again: a change of mind, not a second kept result.
    await description.fill('');
    await use.click();
    await expect(description).not.toHaveValue('');

    expect(await page.evaluate(() => (window as { __events?: unknown[] }).__events)).toEqual([
      { path: 'ai/use/explain', title: 'ai/use/explain', event: true },
      { path: 'ai/kept/explain', title: 'ai/kept/explain', event: true },
    ]);
  });

  test('a description is counted as used, as differing, and once as kept (Story 8.17)', async ({
    page,
    baseURL,
  }) => {
    const seeds = createSeedsOrganism();
    await routeDesigner(page, {
      describe: [
        { outcome: 'ok', result: describeResultFrom(seeds, [{ fact: 'maxAge', value: 5 }]) },
        { outcome: 'ok', result: describeResultFrom(seeds) },
      ],
      statusFallback: { status: 'available' },
    });
    await asProductionHost(page, baseURL!);
    await page.route(COUNT_JS, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.__events = [];
          window.goatcounter = { count: (v) => { if (v.event) window.__events.push(v); } };`,
      }),
    );
    await page.route('**/workspaces/index.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
    await page.goto(`${PROD}/organisms`);
    await page.waitForFunction(() => '__events' in window);
    await page.getByRole('button', { name: '✨ Describe an Organism' }).click();
    await page.getByRole('textbox', { name: 'Describe your organism' }).fill('long-lived cells');
    await page.getByRole('button', { name: '✨ Build draft' }).click();
    const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
    const name = dialog.getByRole('textbox', { name: 'Organism Name' });
    const stored = () =>
      page.evaluate((key) => localStorage.getItem(key) ?? '', STORAGE_KEYS.organisms);
    // The second Save is not a second kept draft.
    for (const saved of ['First Save', 'Second Save']) {
      await name.fill(saved);
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect.poll(stored).toContain(saved);
    }

    expect(await page.evaluate(() => (window as { __events?: unknown[] }).__events)).toEqual([
      { path: 'ai/use/describe', title: 'ai/use/describe', event: true },
      { path: 'ai/mismatch/describe', title: 'ai/mismatch/describe', event: true },
      { path: 'ai/kept/describe', title: 'ai/kept/describe', event: true },
    ]);
  });

  test('a follow-up is counted, and the refined draft once as a kept one (Story 8.18)', async ({
    page,
    baseURL,
  }) => {
    const seeds = createSeedsOrganism();
    await routeDesigner(page, {
      describe: [{ outcome: 'ok', result: describeResultFrom(seeds) }],
      refine: [{ outcome: 'ok', result: { ...describeResultFrom(seeds), name: 'Slower Seeds' } }],
      statusFallback: { status: 'available' },
    });
    await asProductionHost(page, baseURL!);
    await page.route(COUNT_JS, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.__events = [];
          window.goatcounter = { count: (v) => { if (v.event) window.__events.push(v); } };`,
      }),
    );
    await page.route('**/workspaces/index.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
    await page.goto(`${PROD}/organisms`);
    await page.waitForFunction(() => '__events' in window);
    await page.getByRole('button', { name: '✨ Describe an Organism' }).click();
    await page.getByRole('textbox', { name: 'Describe your organism' }).fill('long-lived cells');
    await page.getByRole('button', { name: '✨ Build draft' }).click();
    const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
    await dialog.getByRole('textbox', { name: 'What should change?' }).fill('slower');
    await dialog.getByRole('button', { name: '✨ Change it' }).click();
    await expect(dialog.getByRole('textbox', { name: 'Organism Name' })).toHaveValue(
      'Slower Seeds',
    );
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key) ?? '', STORAGE_KEYS.organisms))
      .toContain('Slower Seeds');

    expect(await page.evaluate(() => (window as { __events?: unknown[] }).__events)).toEqual(
      ['ai/use/describe', 'ai/use/refine', 'ai/kept/describe'].map((path) => ({
        path,
        title: path,
        event: true,
      })),
    );
  });
});
