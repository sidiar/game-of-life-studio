import type { Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { DescribeInput, DescribeResult, DesignerResult, TraitClaim } from '@gol/designer';
import type { Organism } from '@gol/domain';
import { STORAGE_KEYS } from '@gol/persistence';
import {
  createSeedsOrganism,
  createStatueOrganism,
  describeResultFrom,
  type FakeDesigner,
} from '@gol/test-utils';
import { routeDesigner } from './support/designerRoute';
import { expect, test } from './support/test';

/**
 * Story 8.17: ✨ Describe an Organism against the served static export, scripted answers and the real
 * fact runner: prompt, draft, Preview, Save, and the ways it can end without a draft.
 * `routeDesigner` refuses a request the contract would refuse.
 */

const PROMPT = 'cells that never grow old';

const drafted = (
  organism: Organism = createSeedsOrganism(),
  claims: TraitClaim[] = [],
): DesignerResult<DescribeResult> => ({
  outcome: 'ok',
  result: describeResultFrom(organism, claims),
});
/** Seeds keeps no cell for a second cycle, so this is what it measures. */
const SEEDS = drafted(createSeedsOrganism(), [{ fact: 'maxAge', value: 0 }]);
const script = (page: Page, ...describe: DesignerResult<DescribeResult>[]) =>
  routeDesigner(page, { describe, statusFallback: { status: 'available' } });

// The Conway-only seed (`aiTab.spec.ts`'s, copied per the house convention for e2e helpers).
let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/workspaces/index.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function settledEditor(page: Page): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
  await expect(dialog).toBeVisible();
  await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
  return dialog;
}

const trigger = (page: Page) => page.locator('[data-describe-organism]');
const prompt = (page: Page) => page.getByRole('dialog', { name: '✨ Describe an Organism' });
const aiPanel = (dialog: Locator) => dialog.getByRole('tabpanel', { name: '✨ AI', exact: true });
const nameField = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Organism Name' });
const storedOrganisms = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.organisms);
const describeRequests = (fake: FakeDesigner) =>
  fake.calls
    .filter(({ method }) => method === 'describe')
    .map(({ request }) => request as DescribeInput);

/** Nothing half-faded: a scan mid-fade measures no real state. */
async function expectNoViolations(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

async function openPrompt(page: Page): Promise<Locator> {
  await page.goto('/organisms');
  await expect(page.getByText("Conway's Classic", { exact: true })).toBeVisible();
  await trigger(page).click();
  const dialog = prompt(page);
  await expect(dialog).toHaveAttribute('data-entered', '');
  return dialog;
}
async function submit(dialog: Locator, text = PROMPT) {
  await dialog.getByRole('textbox', { name: 'Describe your organism' }).fill(text);
  await dialog.getByRole('button', { name: '✨ Build draft' }).click();
}
async function openDraft(page: Page): Promise<Locator> {
  await submit(await openPrompt(page));
  const dialog = await settledEditor(page);
  await expect(aiPanel(dialog).getByText('✨ AI · draft')).toBeVisible();
  return dialog;
}

test('describe, try it in Preview, save: nothing is stored before Save (AC1, AC2)', async ({
  page,
}) => {
  const fake = await script(page, SEEDS);
  const describe = await openPrompt(page);
  const before = await storedOrganisms(page);
  await expectNoViolations(page);

  // Were the two dialogs ever in the page together? Watched from inside, where no frame is missed.
  await page.evaluate(() => {
    const seen = window as { __together?: boolean };
    seen.__together = false;
    new MutationObserver(() => {
      if (
        document.querySelector('[data-editor-back]') !== null &&
        document.querySelector('#describe-organism-dialog-title') !== null
      ) {
        seen.__together = true;
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await submit(describe);
  await expect(describe.getByRole('status')).toHaveText('✨ Building your organism…');
  const dialog = await settledEditor(page);
  expect(await page.evaluate(() => (window as { __together?: boolean }).__together)).toBe(false);

  await expect(dialog.getByRole('tab', { name: '✨ AI' })).toHaveAttribute('aria-selected', 'true');
  const log = aiPanel(dialog).getByRole('log');
  await expect(log).toContainText('You · ✨ Describe');
  await expect(log).toContainText('✨ AI · draft');
  await expect(log.locator('[data-chip="claim"]')).toHaveText(['maxAge: 0 ✓']);
  await expect(log.locator('[data-mismatch-note]')).toHaveCount(0);
  await expect(nameField(dialog)).toHaveValue('Seeds');
  await expect(dialog.getByRole('textbox', { name: 'Description', exact: true })).toHaveValue(
    PROMPT,
  );
  await expect(dialog.locator('[data-rule-summary]')).toHaveCount(1);
  await expect(dialog.locator('[data-draft-announcement]')).toHaveText(
    'Draft ready: “Seeds”. Nothing is saved until you click Save.',
  );
  await expectNoViolations(page);

  // The Preview was mounted hidden, in a box of no size: only a real browser lays it out.
  await dialog.getByRole('button', { name: 'Try it in Preview' }).click();
  const dish = dialog.locator('[data-preview-dish] canvas').first();
  await expect(dish).toBeVisible();
  const box = (await dish.boundingBox())!;
  expect(box.width).toBeGreaterThan(50);
  expect(box.height).toBeGreaterThan(50);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await dialog.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(dialog.locator('[data-preview-cycle]')).not.toHaveText(/^Cycle0*$/);
  expect(await storedOrganisms(page)).toBe(before);

  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => storedOrganisms(page)).not.toBe(before);
  const stored = Object.values(
    JSON.parse((await storedOrganisms(page))!) as Record<string, Organism>,
  );
  expect(stored.find(({ name }) => name === 'Seeds')?.description).toBe(PROMPT);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Seeds' })).toBeVisible();
  await expect(trigger(page)).toBeFocused();

  expect(describeRequests(fake)).toHaveLength(1);
  expect(describeRequests(fake)[0]).not.toHaveProperty('traitRepair');
});

test('a draft that differs is repaired once, and then says so (CAP-3)', async ({ page }) => {
  const fake = await script(
    page,
    drafted(createSeedsOrganism(), [{ fact: 'maxAge', value: 5 }]),
    drafted(),
  );
  const dialog = await openDraft(page);
  await expect(aiPanel(dialog).locator('[data-mismatch-note]')).toContainText(
    'it has cells that reach age 0 at most.',
  );
  const requests = describeRequests(fake);
  expect(requests).toHaveLength(2);
  expect(requests[1]?.traitRepair?.measured).toMatchObject({ maxAge: 0 });
  await expectNoViolations(page);
});

test('a failure keeps the user, and the prompt, in the Library (AC4)', async ({ page }) => {
  await script(page, { outcome: 'off_topic' });
  const dialog = await openPrompt(page);
  await submit(dialog, 'my homework');
  await expect(dialog.getByRole('alert')).toContainText('I can only help design');
  await expect(dialog.getByRole('textbox')).toHaveValue('my homework');
  await expect(page.getByRole('dialog', { name: 'Organism Editor' })).toHaveCount(0);
  await expectNoViolations(page);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test('without the designer the trigger says why, and Create still works (AC6)', async ({
  page,
}) => {
  await routeDesigner(page, { statusFallback: { status: 'unavailable' } });
  await page.goto('/organisms');
  await expect(trigger(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-describe-reason]')).toContainText(
    'You can still build organisms by hand.',
  );
  await expectNoViolations(page);
  // `force`: Playwright waits for ever for an `aria-disabled` button to be enabled.
  await trigger(page).click({ force: true });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '+ Create New Organism', exact: true }).click();
  await settledEditor(page);
});

test('Try again replaces the whole draft, after asking about hand edits (AC5)', async ({
  page,
}) => {
  const fake = await script(page, SEEDS, drafted(createStatueOrganism()));
  const dialog = await openDraft(page);
  await nameField(dialog).fill('Mine');
  await aiPanel(dialog).getByRole('button', { name: 'Start over from your description' }).click();
  await aiPanel(dialog).getByRole('textbox', { name: 'Your description' }).fill('a still life');
  const again = aiPanel(dialog).getByRole('button', { name: '✨ Try again' });
  await again.click();
  const ask = page.getByRole('dialog', { name: 'Replace this draft?' });
  await expect(ask).toHaveAttribute('data-entered', '');
  await expectNoViolations(page);
  expect(describeRequests(fake)).toHaveLength(1);
  await ask.getByRole('button', { name: 'Replace' }).click();
  await expect(ask).toHaveCount(0);
  await expect(nameField(dialog)).toHaveValue('Statue');
  await expect(dialog.getByRole('textbox', { name: 'Description', exact: true })).toHaveValue(
    'a still life',
  );
  await expect(again).toBeFocused();
  expect(describeRequests(fake).map((request) => request.prompt)).toEqual([PROMPT, 'a still life']);
  expect(await aiPanel(dialog).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});
