import type { Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { STATUS_PATH } from '@gol/designer';
import { STORAGE_KEYS } from '@gol/persistence';
import type { FakeDesignerScript } from '@gol/test-utils';
import { E2E_DESIGNER_ENDPOINT } from './support/designerEndpoint';
import { routeDesigner } from './support/designerRoute';
import { expect, test } from './support/test';

/**
 * Story 8.7: the ✨ AI tab beside Preview & Test, against the served static export. What only a
 * browser shows: that the hidden panel is really hidden, that a canvas survives being `display: none`
 * (jsdom has no `ResizeObserver`), and that the panel's chunk arrives on demand. The history and the
 * dot are unit-tested; nothing here produces a turn until Story 8.8.
 */

/**
 * A sentence only the ✨ AI panel's chunk holds (`AiTabPanel.tsx`, the head line): the Editor's own
 * chunk imports the panel's type and nothing else of it.
 */
const PANEL_MARKER = 'This history is cleared when you close the editor.';

/** Whether any script this page loaded holds `text` (`designerPort.spec.ts`'s helper, copied). */
function loadedScriptsHold(page: Page, text: string): Promise<boolean> {
  return page.evaluate(async (needle) => {
    const sources = [...document.scripts].map((script) => script.src).filter((src) => src !== '');
    const texts = await Promise.all(sources.map(async (src) => (await fetch(src)).text()));
    return texts.some((source) => source.includes(needle));
  }, text);
}

// An empty browser with the Conway-only seed (`organisms.spec.ts`'s `forcePresetFallback`, copied
// per the house convention for e2e helpers): Conway's Classic is in no battle, so ✎ opens the Editor
// with no gate, and its rules keep a blinker running for ever.
test.beforeEach(async ({ page }) => {
  await page.route('**/workspaces/index.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
});

const UNAVAILABLE_SCRIPTS: [string, FakeDesignerScript, string][] = [
  [
    'budget_exhausted',
    { statusFallback: { status: 'budget_exhausted', retryAfterSeconds: 3600 } },
    '✨ AI has reached its limit for today and is resting until tomorrow.',
  ],
  [
    'unavailable',
    { statusFallback: { status: 'unavailable' } },
    'The AI designer is resting right now.',
  ],
];

const EMPTY = 'AI can explain how this organism behaves or suggest names for it.';
const NOTE = 'Paused while hidden: pattern and cycle kept.';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** The Editor, settled: its Fade is read off the container (`organisms.spec.ts`'s `openEditor`). */
async function settledEditor(page: Page): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
  await expect(dialog).toBeVisible();
  await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
  return dialog;
}

async function openConway(page: Page): Promise<Locator> {
  await page.goto('/organisms');
  await page.getByRole('button', { name: "Edit Conway's Classic" }).click();
  return settledEditor(page);
}

const tab = (dialog: Locator, name: string) => dialog.getByRole('tab', { name, exact: true });
const panel = (dialog: Locator, name: string) =>
  dialog.getByRole('tabpanel', { name, exact: true });
const dish = (dialog: Locator) => dialog.getByRole('img', { name: /petri dish/i });
const dishBox = (dialog: Locator) => dialog.locator('[data-preview-dish]');

/** Distinct RGBA values on a canvas, the AR-42-permitted smoke check (`organisms.spec.ts`). */
async function distinctColorCount(canvas: Locator): Promise<number> {
  return canvas.evaluate((el) => {
    const canvasEl = el as HTMLCanvasElement;
    const ctx = canvasEl.getContext('2d');
    if (ctx === null || canvasEl.width === 0) return 0;
    const { data } = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) {
      seen.add([data[i], data[i + 1], data[i + 2], data[i + 3]].join(','));
    }
    return seen.size;
  });
}

/** Three cells in a row near the middle of the 30×20 dish. Returns the empty dish's colour count. */
async function drawBlinker(page: Page, dialog: Locator): Promise<number> {
  const empty = await distinctColorCount(dish(dialog));
  const box = await dish(dialog).boundingBox();
  if (box === null) throw new Error('the dish has no layout box');
  const cell = Math.floor(Math.min(box.width / 30, box.height / 20));
  for (const col of [-1, 0, 1]) {
    await page.mouse.click(box.x + box.width / 2 + (col + 0.5) * cell, box.y + box.height / 2 + 3);
  }
  await page.mouse.move(0, 0);
  await expect.poll(() => distinctColorCount(dish(dialog))).toBeGreaterThan(empty);
  return empty;
}

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

test('the Editor opens on Preview & Test; ✨ AI says what it does; axe on both tabs', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(E2E_DESIGNER_ENDPOINT)) requests.push(request.method());
  });
  const dialog = await openConway(page);

  await expect(dialog.getByRole('tab')).toHaveText(['Preview & Test', '✨ AI']);
  await expect(tab(dialog, 'Preview & Test')).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText(EMPTY)).toHaveCount(0);
  // The ✨ AI panel is there, and really hidden: it is the one with a tab stop of its own.
  const panels = dialog.getByRole('tabpanel', { includeHidden: true });
  await expect(panels).toHaveCount(2);
  await expect(panels.nth(1)).toBeHidden();
  // On demand (AC7): the Editor is open and the panel's code has not been fetched.
  expect(await loadedScriptsHold(page, PANEL_MARKER)).toBe(false);
  await expectNoViolations(page);

  await tab(dialog, '✨ AI').click();
  await expect(panel(dialog, '✨ AI').getByText(EMPTY)).toBeVisible();
  // The control of the `false` above: the marker is in a script once the tab has been opened.
  expect(await loadedScriptsHold(page, PANEL_MARKER)).toBe(true);
  // The preview is still there, and really hidden: no box, no role, no tab stop.
  await expect(dish(dialog)).toHaveCount(0);
  await expect(dishBox(dialog)).toBeAttached();
  await expect(dishBox(dialog)).toBeHidden();
  await tab(dialog, '✨ AI').focus();
  await page.keyboard.press('Tab');
  await expect(panel(dialog, '✨ AI')).toBeFocused();
  await expectNoViolations(page);

  // The Library's check and the Editor's, and nothing since. No request, and so no visitor token.
  await expect.poll(() => requests).toEqual(['GET', 'GET']);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.visitor)).toBeNull();
  expect(errors).toEqual([]);
});

test('a running preview pauses behind ✨ AI, keeps its cycle and its frame, and waits for Play', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const dialog = await openConway(page);
  const empty = await drawBlinker(page, dialog);
  await dialog.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(dishBox(dialog)).toHaveAttribute('data-status', 'playing');
  await expect(dishBox(dialog)).not.toHaveAttribute('data-cycle', '0');

  await tab(dialog, '✨ AI').click();
  await expect(dishBox(dialog)).toBeHidden();
  await expect(dishBox(dialog)).toHaveAttribute('data-status', 'paused');
  const cycle = (await dishBox(dialog).getAttribute('data-cycle')) as string;
  expect(Number(cycle)).toBeGreaterThan(0);
  // Real time, on purpose: a run that had not stopped would be several cycles further.
  await page.waitForTimeout(600);

  await tab(dialog, 'Preview & Test').click();
  await expect(dialog.getByText(NOTE)).toBeVisible();
  await expect.poll(() => distinctColorCount(dish(dialog))).toBeGreaterThan(empty);
  await page.waitForTimeout(600);
  await expect(dishBox(dialog)).toHaveAttribute('data-status', 'paused');
  await expect(dishBox(dialog)).toHaveAttribute('data-cycle', cycle);

  await dialog.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(dialog.getByText(NOTE)).toHaveCount(0);
  await expect(dishBox(dialog)).not.toHaveAttribute('data-cycle', cycle);
  expect(errors).toEqual([]);
});

test('a drawing at rest survives a round trip through ✨ AI, and can still be drawn on', async ({
  page,
}) => {
  const dialog = await openConway(page);
  const empty = await drawBlinker(page, dialog);
  await tab(dialog, '✨ AI').click();
  await expect(panel(dialog, '✨ AI')).toBeVisible();
  await tab(dialog, 'Preview & Test').click();

  await expect.poll(() => distinctColorCount(dish(dialog))).toBeGreaterThan(empty);
  await expect(dialog.getByText(NOTE)).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect.poll(() => distinctColorCount(dish(dialog))).toBe(empty);
  await drawBlinker(page, dialog);
});

for (const [name, script, reason] of UNAVAILABLE_SCRIPTS) {
  test(`${name}: the tab says why, and the organism is still edited and saved`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await routeDesigner(page, script);
    const dialog = await openConway(page);
    await tab(dialog, '✨ AI').click();
    // The box: the disabled shortcut below it carries the same words (Story 8.8).
    await expect(panel(dialog, '✨ AI').getByRole('status')).toContainText(reason);
    await expectNoViolations(page);

    await dialog.getByRole('textbox', { name: 'Organism Name' }).fill('Made by hand');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.organisms))
      .toContain('Made by hand');
    expect(errors).toEqual([]);
  });
}

test('the Editor over a battle has both tabs, and is the first to ask for the status', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(E2E_DESIGNER_ENDPOINT)) {
      requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  await page.goto('/battle/new');
  const create = page.getByRole('button', { name: '+ Create New Organism', exact: true });
  await expect(create).toBeEnabled();
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);

  await create.click();
  const dialog = await settledEditor(page);
  await expect(dialog.getByRole('tab')).toHaveText(['Preview & Test', '✨ AI']);
  await expect(tab(dialog, 'Preview & Test')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => requests).toEqual([`GET ${STATUS_PATH}`]);
});
