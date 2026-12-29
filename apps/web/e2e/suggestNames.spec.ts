import type { Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { DESIGN_PATH, type DesignerResult, type NamesInput, type NamesOutput } from '@gol/designer';
import { STORAGE_KEYS } from '@gol/persistence';
import type { FakeDesigner } from '@gol/test-utils';
import { E2E_DESIGNER_ENDPOINT } from './support/designerEndpoint';
import { routeDesigner } from './support/designerRoute';
import { expect, test } from './support/test';

/**
 * Story 8.8: ✨ Suggest names against the served static export and scripted answers: ask, pick, save
 * (CAP-8), and the first turns that go through the whole app, so also the dot and the history of
 * Story 8.7. `routeDesigner` refuses a request the contract would refuse.
 */

const FIRST = ['Reef Runner', 'Tidal Bloom', 'Polyp Parade', 'Sea Fan', 'Atoll'];
const SECOND = ['Kelp Drift', 'Spume', 'Shoal', 'Moon Tide', 'Coral Clock'];
const EMPTY = 'AI can explain how this organism behaves or suggest names for it.';

const ok = (names: string[]): DesignerResult<NamesOutput> => ({ outcome: 'ok', result: { names } });
const script = (page: Page, ...suggestNames: DesignerResult<NamesOutput>[]) =>
  routeDesigner(page, { suggestNames, statusFallback: { status: 'available' } });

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
async function createOrganism(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: '+ Create New Organism', exact: true }).click();
  return settledEditor(page);
}
async function openNew(page: Page): Promise<Locator> {
  await page.goto('/organisms');
  return createOrganism(page);
}

const nameField = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Organism Name' });
const nameTrigger = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Suggest names', exact: true });
const shortcut = (dialog: Locator) =>
  dialog.getByRole('button', { name: '✨ Suggest names', exact: true });
const aiPanel = (dialog: Locator) => dialog.getByRole('tabpanel', { name: '✨ AI', exact: true });
const picks = (dialog: Locator) => aiPanel(dialog).locator('button[aria-pressed]');
const storedOrganisms = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.organisms);
const nameRequests = (fake: FakeDesigner) =>
  fake.calls
    .filter(({ method }) => method === 'suggestNames')
    .map(({ request }) => request as NamesInput);

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

test('ask, pick and save: nothing is stored before Save (AC1, AC2, AC9)', async ({ page }) => {
  await script(page, ok(FIRST));
  const dialog = await openNew(page);
  const before = await storedOrganisms(page);

  await nameTrigger(dialog).click();
  await expect(dialog.getByRole('tab', { name: '✨ AI' })).toHaveAttribute('aria-selected', 'true');
  await expect(aiPanel(dialog).getByText('Names for “New Organism”')).toBeVisible();
  await expect(picks(dialog)).toHaveText(FIRST);
  await expect(nameField(dialog)).toHaveValue('');
  // The tooltip of the control that was clicked fades out first: a scan mid-fade measures no real state.
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expectNoViolations(page);

  const pick = dialog.getByRole('button', { name: 'Tidal Bloom', exact: true });
  await pick.click();
  await expect(nameField(dialog)).toHaveValue('Tidal Bloom');
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expectNoViolations(page);
  expect(await storedOrganisms(page)).toBe(before);

  // Unsaved: the Editor asks before it closes.
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Keep Editing' }).click();
  await expect(page.getByRole('dialog', { name: /unsaved/i })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => storedOrganisms(page)).toContain('Tidal Bloom');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tidal Bloom' })).toBeVisible();
});

test('asking again excludes the names already shown, and lists the new ones last (AC3)', async ({
  page,
}) => {
  const fake = await script(page, ok(FIRST), ok(SECOND));
  const dialog = await openNew(page);
  await nameTrigger(dialog).click();
  await expect(picks(dialog)).toHaveCount(5);
  await nameTrigger(dialog).click();
  await expect(picks(dialog)).toHaveText([...FIRST, ...SECOND]);
  // The answer that settled in place is scrolled to.
  await expect(picks(dialog).last()).toBeInViewport();
  expect(nameRequests(fake).map(({ exclude }) => exclude)).toEqual([[], FIRST]);
});

test('a name the library already has, in another case, is hidden (AC4)', async ({ page }) => {
  const fake = await script(page, ok(["CONWAY'S classic", ...FIRST.slice(0, 4)]));
  const dialog = await openNew(page);
  await nameTrigger(dialog).click();
  await expect(picks(dialog)).toHaveText(FIRST.slice(0, 4));
  expect(nameRequests(fake)[0]?.libraryNames).toEqual(["Conway's Classic"]);
});

test('a result that lands behind Preview & Test puts the dot on ✨ AI until it is opened', async ({
  page,
}) => {
  await script(page, ok(FIRST));
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`${E2E_DESIGNER_ENDPOINT}${DESIGN_PATH}`, async (route) => {
    await held;
    await route.fallback();
  });
  const dialog = await openNew(page);
  await nameTrigger(dialog).click();
  await expect(aiPanel(dialog).getByText('Thinking of names…')).toBeVisible();
  // Both controls are off while it runs; the shortcut is gone, because there are turns.
  await expect(nameTrigger(dialog)).toHaveAttribute('aria-disabled', 'true');
  await expect(shortcut(dialog)).toHaveCount(0);

  await dialog.getByRole('tab', { name: 'Preview & Test' }).click();
  release();
  const lit = dialog.getByRole('tab', { name: '✨ AI, new result', exact: true });
  await expect(lit).toBeVisible();
  await expect(
    dialog.getByRole('status').filter({ hasText: 'New result in the ✨ AI tab.' }),
  ).toHaveCount(1);
  await lit.click();
  await expect(dialog.getByRole('tab', { name: '✨ AI', exact: true })).toBeVisible();
  await expect(picks(dialog)).toHaveText(FIRST);
});

test('an Editor opened again has no history, and its shortcut asks like the Name ✨', async ({
  page,
}) => {
  const fake = await script(page, ok(FIRST), ok(SECOND));
  let dialog = await openNew(page);
  await nameTrigger(dialog).click();
  await expect(picks(dialog)).toHaveCount(5);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  dialog = await createOrganism(page);
  await dialog.getByRole('tab', { name: '✨ AI', exact: true }).click();
  await expect(aiPanel(dialog).getByText(EMPTY)).toBeVisible();
  await expect(picks(dialog)).toHaveCount(0);
  await shortcut(dialog).focus();
  await page.keyboard.press('Enter');
  await expect(picks(dialog)).toHaveText(SECOND);
  await expect(aiPanel(dialog)).toBeFocused();
  // A new session: the names of the last one are not excluded.
  expect(nameRequests(fake).map(({ exclude }) => exclude)).toEqual([[], []]);
});

test('from a battle, the same action (AC1)', async ({ page }) => {
  await script(page, ok(FIRST));
  await page.goto('/battle/new');
  await expect(
    page.getByRole('button', { name: '+ Create New Organism', exact: true }),
  ).toBeEnabled();
  const dialog = await createOrganism(page);
  await nameTrigger(dialog).click();
  await expect(picks(dialog)).toHaveText(FIRST);
});

test('a failure is a turn and leaves the name; only a reached cap disables both controls (AC7)', async ({
  page,
  browserName,
}) => {
  await script(
    page,
    { outcome: 'rate_limited', retryAfterSeconds: 60 },
    { outcome: 'budget_exhausted', retryAfterSeconds: 3600 },
  );
  const dialog = await openNew(page);
  await nameField(dialog).fill('By hand');
  await nameTrigger(dialog).click();
  await expect(aiPanel(dialog).getByText(/You've designed a lot/)).toBeVisible();
  await expect(nameField(dialog)).toHaveValue('By hand');
  await expect(nameTrigger(dialog)).not.toHaveAttribute('aria-disabled');

  await nameTrigger(dialog).click();
  await expect(aiPanel(dialog).getByRole('log')).toContainText(
    '✨ AI has reached its limit for today and is resting until tomorrow.',
  );
  await expect(nameTrigger(dialog)).toHaveAttribute('aria-disabled', 'true');
  await expect(nameField(dialog)).toHaveValue('By hand');

  // The reason, for a keyboard: the disabled control is still in the tab order.
  await page.mouse.move(0, 0);
  await nameField(dialog).focus();
  // WebKit needs Alt+Tab to move the focus off a text input (`organisms.spec.ts`).
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(nameTrigger(dialog)).toBeFocused();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toHaveText(
    '✨ AI has reached its limit for today and is resting until tomorrow.',
  );
  await expect(tooltip.locator('.MuiTooltip-tooltip')).toHaveCSS('opacity', '1');
  await expectNoViolations(page);
  // Escape is the tooltip's first, and only then the Editor's. The draft is unsaved, so an Escape
  // that reached the Editor would show its prompt, with the dialog still visible behind it.
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('dialog', { name: /unsaved/i })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /unsaved/i })).toBeVisible();
});

test('with the cap already reached, both controls are off from the start', async ({ page }) => {
  await routeDesigner(page, {
    statusFallback: { status: 'budget_exhausted', retryAfterSeconds: 3600 },
  });
  const dialog = await openNew(page);
  await expect(nameTrigger(dialog)).toHaveAttribute('aria-disabled', 'true');
  await dialog.getByRole('tab', { name: '✨ AI', exact: true }).click();
  await expect(shortcut(dialog)).toHaveAttribute('aria-disabled', 'true');
  await expectNoViolations(page);
  // Not Playwright's `click()`, which waits for an enabled control: nothing is sent, and the
  // script, which has no answer for it, would fail the test if it were.
  await shortcut(dialog).dispatchEvent('click');
  await nameTrigger(dialog).dispatchEvent('click');
  await expect(aiPanel(dialog).getByText(EMPTY)).toBeVisible();
});

test('five names of 50 characters wrap inside the 350px panel', async ({ page }) => {
  const long = ['A', 'B', 'C', 'D', 'E'].map((letter) => letter.repeat(50));
  await script(page, ok(long));
  const dialog = await openNew(page);
  await nameTrigger(dialog).click();
  await expect(picks(dialog)).toHaveText(long);
  await picks(dialog).first().click();
  await expect(picks(dialog).first()).toContainText('✓ in Name');
  const overflow = await aiPanel(dialog).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBe(0);
});
