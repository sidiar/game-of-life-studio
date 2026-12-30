import type { Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  DESIGN_PATH,
  validateExplainOutput,
  type DesignerResult,
  type ExplainInput,
  type ExplainOutput,
} from '@gol/designer';
import {
  CURRENT_FORMAT_VERSION,
  MAX_ORGANISM_DESCRIPTION_LENGTH,
  type Organism,
} from '@gol/domain';
import { STORAGE_KEYS } from '@gol/persistence';
import { CONWAYS_CLASSIC, createShadowedOrganism, faithfulExplanation } from '@gol/test-utils';
import { E2E_DESIGNER_ENDPOINT } from './support/designerEndpoint';
import { routeDesigner } from './support/designerRoute';
import { expect, test } from './support/test';

/**
 * Story 8.13: ✨ Explain this organism against the served static export. The organism is measured by
 * the real fact runner, from its own chunk; only the endpoint's answer is made here, from the request
 * it got (`faithfulExplanation`), because the app checks it against what it measured.
 */

const AVAILABLE = { statusFallback: { status: 'available' } } as const;
const answered = (input: ExplainInput): DesignerResult<ExplainOutput> => ({
  outcome: 'ok',
  result: faithfulExplanation(input),
});
const explained = (page: Page) => routeDesigner(page, AVAILABLE, { explain: answered });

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

/** A library of its own instead of the seed. Written once: a reload keeps what the app stored. */
async function seedLibrary(page: Page, ...organisms: Organism[]) {
  await page.addInitScript(
    ([keys, formatVersion, record]) => {
      if (localStorage.getItem(keys.organisms) !== null) return;
      localStorage.setItem(keys.schema, JSON.stringify({ formatVersion }));
      localStorage.setItem(keys.battles, '{}');
      localStorage.setItem(keys.organisms, JSON.stringify(record));
    },
    [
      STORAGE_KEYS,
      CURRENT_FORMAT_VERSION,
      Object.fromEntries(organisms.map((organism) => [organism.id, organism])),
    ] as const,
  );
}

async function settledEditor(page: Page): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
  await expect(dialog).toBeVisible();
  await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
  return dialog;
}
async function edit(page: Page, name: string): Promise<Locator> {
  await page.goto('/organisms');
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  return settledEditor(page);
}

const triggers = (dialog: Locator) =>
  dialog.getByRole('button', { name: '✨ Explain this organism', exact: true });
/** The Column 1 trigger comes first in the DOM, the empty tab's shortcut after it. */
const trigger = (dialog: Locator) => triggers(dialog).first();
const aiTab = (dialog: Locator) => dialog.getByRole('tab', { name: '✨ AI', exact: true });
const aiPanel = (dialog: Locator) => dialog.getByRole('tabpanel', { name: '✨ AI', exact: true });
const log = (dialog: Locator) => dialog.getByRole('log', { name: 'AI results' });
const chips = (dialog: Locator) => aiPanel(dialog).locator('[data-chip]');
const useButton = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Use as description', exact: true });
const description = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Description' });
const storedOrganisms = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.organisms);

/** Nothing half-faded: a scan mid-fade measures no real state. */
async function expectNoViolations(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}
async function expectNoOverflow(dialog: Locator) {
  expect(await aiPanel(dialog).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
}

test('explain, use as the description, save: the rules stay as they were (AC1, AC5)', async ({
  page,
}) => {
  const designer = await explained(page);
  const dialog = await edit(page, "Conway's Classic");
  const before = await storedOrganisms(page);

  await trigger(dialog).click();
  await expect(aiTab(dialog)).toHaveAttribute('aria-selected', 'true');
  await expect(log(dialog)).toContainText("What will “Conway's Classic” actually do?");
  await expect(chips(dialog).filter({ hasText: 'trend:' })).toHaveCount(1);
  await expect(chips(dialog).filter({ hasText: 'oscillation:' })).toHaveCount(1);
  await expect(chips(dialog).filter({ hasText: 'maxAge: ≥ 7' })).toHaveCount(1);
  expect(designer.explainInputs).toHaveLength(1);
  const input = designer.explainInputs[0]!;
  expect(input.facts.solo.extinction).toHaveLength(3);
  // The control: the answer the app accepted is one the contract accepts for that request.
  expect(validateExplainOutput(faithfulExplanation(input), input).ok).toBe(true);
  await expectNoOverflow(dialog);
  await expectNoViolations(page);

  const note = await aiPanel(dialog)
    .getByText(/^Only the first \d+ of \d+ sentences fit in a description\.$/)
    .textContent();
  const used = Number(note?.match(/first (\d+)/)?.[1]);
  const text = faithfulExplanation(input)
    .sentences.slice(0, used)
    .map((sentence) => sentence.text)
    .join(' ');

  await useButton(dialog).click();
  const ask = page.getByRole('dialog', { name: 'Replace description?' });
  await expect(ask).toHaveAttribute('data-entered', '');
  await expect(ask).toContainText(text);
  await expectNoViolations(page);
  await ask.getByRole('button', { name: 'Replace' }).click();
  await expect(ask).toHaveCount(0);
  await expect(description(dialog)).toHaveValue(text);
  expect(text.length).toBeLessThanOrEqual(MAX_ORGANISM_DESCRIPTION_LENGTH);
  await expect(useButton(dialog)).toBeFocused();
  await expect(useButton(dialog)).toHaveAttribute('aria-pressed', 'true');
  expect(await storedOrganisms(page)).toBe(before);

  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => storedOrganisms(page)).not.toBe(before);
  const stored = JSON.parse((await storedOrganisms(page))!) as Record<string, Organism>;
  expect(stored[CONWAYS_CLASSIC.id]?.description).toBe(text);
  expect(stored[CONWAYS_CLASSIC.id]?.survivalRules).toEqual(CONWAYS_CLASSIC.survivalRules);
});

test('a request that fails keeps the rule checks, and its button shows the rule (AC3)', async ({
  page,
}) => {
  await seedLibrary(page, CONWAYS_CLASSIC, createShadowedOrganism());
  await routeDesigner(page, { ...AVAILABLE, explain: [{ outcome: 'unavailable' }] });
  const dialog = await edit(page, 'Shadowed');
  await trigger(dialog).click();
  await expect(log(dialog)).toContainText('The AI designer is resting right now.');
  const warning = log(dialog).locator('[data-warning="shadowedByDie"]');
  await expect(warning).toContainText('This Survive rule never applies');
  await expectNoOverflow(dialog);
  await expectNoViolations(page);

  await warning.getByRole('button', { name: 'Rule 2' }).click();
  const summary = dialog.locator('[data-rule-id="fact-rule-shadowed-survive"] [data-rule-summary]');
  await expect(summary).toBeFocused();
  await expect(summary).toBeInViewport();
});

test('with the designer off the tab shows the rule checks by themselves (AC3)', async ({
  page,
}) => {
  await seedLibrary(page, CONWAYS_CLASSIC, createShadowedOrganism());
  await routeDesigner(page, { statusFallback: { status: 'unavailable' } });
  const dialog = await edit(page, 'Shadowed');
  await expect(trigger(dialog)).toHaveAttribute('aria-disabled', 'true');
  await aiTab(dialog).click();
  const checks = dialog.getByRole('region', { name: 'Rule checks · no AI needed' });
  await expect(checks).toContainText('✨ Explain is off: The AI designer is resting right now.');
  await expect(checks.locator('[data-warning="shadowedByDie"]')).toBeVisible();
  await expect(triggers(dialog)).toHaveCount(2);
  await expect(triggers(dialog).nth(1)).toHaveAttribute('aria-disabled', 'true');
  await expectNoOverflow(dialog);
  await expectNoViolations(page);

  await trigger(dialog).focus();
  // WebKit shows no focus ring for a scripted focus, and the tooltip waits for one.
  await trigger(dialog).hover();
  await expect(page.getByRole('tooltip')).toHaveText('The AI designer is resting right now.');
});

test('with no rules both controls are off, and Suggest names is not (AC2)', async ({ page }) => {
  await page.goto('/organisms');
  await page.getByRole('button', { name: '+ Create New Organism', exact: true }).click();
  const dialog = await settledEditor(page);
  await aiTab(dialog).click();
  await expect(triggers(dialog)).toHaveCount(2);
  for (const control of await triggers(dialog).all()) {
    await expect(control).toHaveAttribute('aria-disabled', 'true');
    await expect(control).toHaveAccessibleDescription(
      "Add a rule first: there's nothing to explain yet.",
    );
  }
  await expect(
    dialog.getByRole('button', { name: '✨ Suggest names', exact: true }),
  ).not.toHaveAttribute('aria-disabled');
});

test('while the answer is awaited the Editor is live; the dot, then Try it in Preview (AC2, AC7)', async ({
  page,
}) => {
  await explained(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`${E2E_DESIGNER_ENDPOINT}${DESIGN_PATH}`, async (route) => {
    await held;
    await route.fallback();
  });
  const dialog = await edit(page, "Conway's Classic");
  await trigger(dialog).click();
  await expect(log(dialog)).toContainText('Running 3 test dishes, then explaining…');
  const name = dialog.getByRole('textbox', { name: 'Organism Name' });
  await name.fill('Typed meanwhile');
  await expect(name).toHaveValue('Typed meanwhile');
  const preview = dialog.getByRole('tab', { name: 'Preview & Test' });
  await preview.click();
  await expect(preview).toHaveAttribute('aria-selected', 'true');

  release();
  await dialog.getByRole('tab', { name: '✨ AI, new result', exact: true }).click();
  await dialog.getByRole('button', { name: 'Try it in Preview' }).click();
  await expect(preview).toHaveAttribute('aria-selected', 'true');
  await expect(preview).toBeFocused();
});

test('from a battle, the same action (AC1)', async ({ page }) => {
  // A battle opened first seeds no library, and its roster starts with Conway's Classic if there is one.
  await seedLibrary(page, CONWAYS_CLASSIC);
  await explained(page);
  await page.goto('/battle/new');
  await page.getByRole('button', { name: "Edit Conway's Classic" }).click();
  const dialog = await settledEditor(page);
  await trigger(dialog).click();
  await expect(chips(dialog).filter({ hasText: 'trend:' })).toHaveCount(1);
});
