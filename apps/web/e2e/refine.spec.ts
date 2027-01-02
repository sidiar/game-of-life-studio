import type { Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { DescribeResult, DesignerResult, RefineInput } from '@gol/designer';
import type { Organism } from '@gol/domain';
import { STORAGE_KEYS } from '@gol/persistence';
import { createSeedsOrganism, describeResultFrom, type FakeDesigner } from '@gol/test-utils';
import { routeDesigner } from './support/designerRoute';
import { expect, test } from './support/test';

/**
 * Story 8.18: ✨ Change it against the served static export, scripted answers: a follow-up changes
 * the draft as it stands, and "Try again" is behind its disclosure. `routeDesigner` refuses a
 * request the contract would refuse.
 */

const PROMPT = 'cells that never grow old';
const SLOWER = 'make it spread slower';
const OFF_TOPIC =
  'I can only change how this organism lives, grows or dies. Try saying what should be different.';

const SEEDS = createSeedsOrganism();
const drafted: DesignerResult<DescribeResult> = {
  outcome: 'ok',
  result: describeResultFrom(SEEDS),
};
/** Seeds with a second rule, and no colour of the model's. */
const refined = (): DesignerResult<DescribeResult> => {
  const { colorToken: _dropped, ...result } = describeResultFrom(SEEDS);
  return {
    outcome: 'ok',
    result: {
      ...result,
      rules: [
        ...result.rules,
        {
          conditions: [{ property: 'age', operator: 'lt', pattern: 3 }],
          action: 'survive',
          summary: 'A young cell lives on.',
        },
      ],
    },
  };
};

const script = (page: Page, ...refine: DesignerResult<DescribeResult>[]) =>
  routeDesigner(page, { describe: [drafted], refine, statusFallback: { status: 'available' } });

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

const aiPanel = (dialog: Locator) => dialog.getByRole('tabpanel', { name: '✨ AI', exact: true });
const nameField = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Organism Name' });
const box = (dialog: Locator) =>
  aiPanel(dialog).getByRole('textbox', { name: 'What should change?' });
const startOver = (dialog: Locator) =>
  aiPanel(dialog).getByRole('button', { name: 'Start over from your description' });
const save = (dialog: Locator) => dialog.getByRole('button', { name: 'Save', exact: true });
const stored = async (page: Page) =>
  Object.values(
    JSON.parse(
      (await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEYS.organisms)) ?? '{}',
    ) as Record<string, Organism>,
  );
const refines = (fake: FakeDesigner) =>
  fake.calls
    .filter(({ method }) => method === 'refine')
    .map(({ request }) => request as RefineInput);

/** Nothing half-faded: a scan mid-fade measures no real state. */
async function expectNoViolations(page: Page) {
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

async function openDraft(page: Page): Promise<Locator> {
  await page.goto('/organisms');
  await expect(page.getByText("Conway's Classic", { exact: true })).toBeVisible();
  await page.locator('[data-describe-organism]').click();
  const prompt = page.getByRole('dialog', { name: '✨ Describe an Organism' });
  await expect(prompt).toHaveAttribute('data-entered', '');
  await prompt.getByRole('textbox', { name: 'Describe your organism' }).fill(PROMPT);
  await prompt.getByRole('button', { name: '✨ Build draft' }).click();
  const dialog = page.getByRole('dialog', { name: 'Organism Editor' });
  await expect(dialog).toBeVisible();
  await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
  await expect(aiPanel(dialog).getByText('✨ AI · draft')).toBeVisible();
  return dialog;
}

const followUp = async (dialog: Locator, text: string) => {
  await box(dialog).fill(text);
  await box(dialog).press('Enter');
};

test('a follow-up changes the draft as it stands, by hand edits included', async ({ page }) => {
  const fake = await script(page, refined());
  const dialog = await openDraft(page);
  const color = await dialog.getByRole('button', { name: 'Change Color' }).getAttribute('style');
  await nameField(dialog).fill('Mine');
  await followUp(dialog, SLOWER);

  const log = aiPanel(dialog).getByRole('log');
  await expect(log).toContainText(`You · ✨ Change it${SLOWER}`);
  await expect(log).toContainText('I changed “Seeds”. It now has 2 rules.');
  await expect(log.getByText('✨ AI · draft')).toHaveCount(2);
  await expect(nameField(dialog)).toHaveValue('Seeds');
  await expect(dialog.locator('[data-rule-summary]')).toHaveCount(2);
  await expect(dialog.getByRole('textbox', { name: 'Description', exact: true })).toHaveValue(
    PROMPT,
  );
  expect(await dialog.getByRole('button', { name: 'Change Color' }).getAttribute('style')).toBe(
    color,
  );
  await expect(box(dialog)).toHaveValue('');

  const [request] = refines(fake);
  expect(request).toMatchObject({
    instruction: SLOWER,
    history: [PROMPT],
    draft: { name: 'Mine' },
  });
  expect(request?.draft.rules).toHaveLength(1);
  expect(request?.draft.rules[0]?.id).toBeTruthy();
  expect(request).not.toHaveProperty('organismId');
  expect(await stored(page)).not.toContainEqual(expect.objectContaining({ name: 'Seeds' }));
});

test('once saved, a follow-up carries the id, and Save keeps one organism', async ({ page }) => {
  const fake = await script(page, refined(), refined());
  const dialog = await openDraft(page);
  await followUp(dialog, SLOWER);
  await expect(aiPanel(dialog).getByRole('log')).toContainText('I changed');
  await save(dialog).click();
  await expect.poll(async () => (await stored(page)).map(({ name }) => name)).toContain('Seeds');
  const { id } = (await stored(page)).find(({ name }) => name === 'Seeds')!;
  await expect(save(dialog)).toBeEnabled();
  await followUp(dialog, 'funnier');
  await expect.poll(() => refines(fake).length).toBe(2);
  expect(refines(fake)[1]).toMatchObject({ organismId: id, history: [PROMPT, SLOWER] });
  await expect(aiPanel(dialog).getByRole('log').getByText('✨ AI · draft')).toHaveCount(3);
  await nameField(dialog).fill('Saved twice');
  await save(dialog).click();
  await expect
    .poll(async () => (await stored(page)).filter((each) => each.id === id).map((o) => o.name))
    .toEqual(['Saved twice']);
  expect((await stored(page)).filter(({ name }) => name === 'Seeds')).toEqual([]);
});

test('a failure leaves the draft and the text, and says so', async ({ page }) => {
  await script(page, { outcome: 'off_topic' });
  const dialog = await openDraft(page);
  await followUp(dialog, 'my homework');
  await expect(aiPanel(dialog).getByRole('log')).toContainText(OFF_TOPIC);
  await expect(nameField(dialog)).toHaveValue('Seeds');
  await expect(dialog.locator('[data-rule-summary]')).toHaveCount(1);
  await expect(box(dialog)).toHaveValue('my homework');
});

test('Try again is behind its disclosure, closed at first', async ({ page }) => {
  const fake = await routeDesigner(page, {
    describe: [drafted, drafted],
    statusFallback: { status: 'available' },
  });
  const dialog = await openDraft(page);
  await expect(startOver(dialog)).toHaveAttribute('aria-expanded', 'false');
  await expect(aiPanel(dialog).getByRole('button', { name: '✨ Try again' })).toHaveCount(0);
  await expectNoViolations(page);
  await startOver(dialog).click();
  await expect(startOver(dialog)).toHaveAttribute('aria-expanded', 'true');
  await expectNoViolations(page);
  await aiPanel(dialog).getByRole('textbox', { name: 'Your description' }).fill('a still life');
  await aiPanel(dialog).getByRole('button', { name: '✨ Try again' }).click();
  await expect.poll(() => fake.calls.filter(({ method }) => method === 'describe').length).toBe(2);
  await expect(dialog.getByRole('textbox', { name: 'Description', exact: true })).toHaveValue(
    'a still life',
  );
  expect(await aiPanel(dialog).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});
