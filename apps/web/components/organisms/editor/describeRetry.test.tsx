import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DescribeInput, DescribeResult, DesignerResult } from '@gol/designer';
import type { Organism } from '@gol/domain';
import {
  CONWAYS_CLASSIC,
  createFakeDesigner,
  createFakeRepositories,
  createSeedsOrganism,
  createStatueOrganism,
  describeResultFrom,
} from '@gol/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { ruleContentHash } from '@/lib/organisms/ruleContentHash';
import { PALETTE, resolvePaletteColor } from '@/lib/palette/paletteRegistry';
import OrganismEditorModal from './OrganismEditorModal';

/** "Try again" in a session opened on a generated draft, through the modal (Story 8.17). */

vi.setConfig({ testTimeout: 60_000 });
configure({ asyncUtilTimeout: 20_000 });
vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
beforeEach(() => vi.mocked(countAiEvent).mockClear());

const PROMPT = 'nothing ever survives';
const AGAIN = 'nothing ever changes';
type Answer = DesignerResult<DescribeResult>;
const OTHER_COLOR = PALETTE.at(-1)!;
const SECOND: Answer = {
  outcome: 'ok',
  result: {
    ...describeResultFrom(createStatueOrganism()),
    dominance: 77,
    agingEnabled: true,
    colorToken: OTHER_COLOR.id,
  },
};

async function seedDraft(): Promise<Organism> {
  const seeds = createSeedsOrganism();
  return {
    ...seeds,
    description: PROMPT,
    survivalRules: await Promise.all(
      seeds.survivalRules.map(async (rule) => ({
        ...rule,
        payload: { ...rule.payload, summary: 'Born beside two.' },
        contentHash: await ruleContentHash(rule),
      })),
    ),
  };
}

async function mount(
  answer: (input: DescribeInput, signal: AbortSignal) => Promise<Answer> = async () => SECOND,
  { plain = false } = {},
) {
  const { organisms } = createFakeRepositories({ organisms: [CONWAYS_CLASSIC] });
  const save = vi.spyOn(organisms, 'save');
  const onClose = vi.fn();
  const port = vi.fn(answer);
  const report = { name: 'Seeds', ruleCount: 1, claims: [], mismatches: [] };
  const draft = await seedDraft();
  const reportBudgetExhausted = vi.fn();
  render(
    <OrganismEditorModal
      designer={{ ...createFakeDesigner({}), describe: port as never }}
      availability={{ status: null, reportBudgetExhausted }}
      open
      origin="library"
      organism={null}
      seed={plain ? null : { draft, session: { prompt: PROMPT, report } }}
      onClose={onClose}
      onSaved={vi.fn()}
      library={[CONWAYS_CLASSIC]}
      battleSummaries={[]}
      organisms={organisms}
    />,
  );
  // The prompt and "Try again" sit behind the disclosure since Story 8.18.
  if (!plain) {
    fireEvent.click(
      await screen.findByRole('button', { name: 'Start over from your description' }),
    );
  }
  return { save, onClose, port, reportBudgetExhausted };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const input = () => screen.findByRole('textbox', { name: 'Your description' });
const again = () => screen.getByRole('button', { name: '✨ Try again' });
const log = () => screen.getByRole('log');
const rebuilt = () => waitFor(() => expect(log()).toHaveTextContent('I built “Statue”'));
const question = async () => {
  const dialog = await screen.findByRole('dialog', { name: 'Replace this draft?' });
  await waitFor(() => expect(dialog).toHaveAttribute('data-entered', ''));
  return within(dialog);
};
const questionGone = () =>
  waitFor(() => expect(screen.queryByRole('dialog', { name: 'Replace this draft?' })).toBeNull());
const events = () => vi.mocked(countAiEvent).mock.calls.map(([path]) => path);

describe('✨ Try again', () => {
  it('keeps the edited prompt across a tab switch, and with no hand edits runs at once (AC5)', async () => {
    const user = userEvent.setup();
    const { port, save, onClose } = await mount();
    expect(await input()).toHaveValue(PROMPT);
    await user.clear(await input());
    expect(again()).toHaveAttribute('aria-disabled', 'true');
    await user.type(await input(), AGAIN);
    await user.click(screen.getByRole('tab', { name: 'Preview & Test' }));
    await user.click(screen.getByRole('tab', { name: '✨ AI' }));
    expect(await input()).toHaveValue(AGAIN);

    await user.click(again());
    expect(screen.queryByRole('dialog', { name: 'Replace this draft?' })).toBeNull();
    expect(log()).toHaveTextContent(`You · ✨ Try again${AGAIN}`);
    expect(log()).toHaveTextContent('Rebuilding the draft…');
    await rebuilt();
    expect(port).toHaveBeenCalledTimes(1);
    expect(port.mock.calls[0]![0]).toMatchObject({ prompt: AGAIN });
    expect(port.mock.calls[0]![0]).not.toHaveProperty('traitRepair');
    expect(again()).toHaveFocus();
    expect(events()).toEqual(['ai/use/describe']);

    // The whole draft.
    expect(field('Organism Name')).toHaveValue('Statue');
    expect(field('Description')).toHaveValue(AGAIN);
    expect(field('Dominance value')).toHaveValue('77');
    expect(screen.getByRole('switch', { name: 'Aging Degradation' })).toBeChecked();
    const summaries = [...document.querySelectorAll<HTMLInputElement>('[data-rule-summary]')];
    expect(summaries.map(({ value }) => value)).toEqual(['One of the survive rules.']);
    await user.click(screen.getByRole('button', { name: 'Change Color' }));
    expect(screen.getByRole('radio', { checked: true })).toHaveAccessibleName(
      resolvePaletteColor(OTHER_COLOR.id).name,
    );
    // Still unsaved.
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('dialog', { name: /unsaved/i })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks before it replaces hand edits: Cancel keeps them, Replace does not (AC5)', async () => {
    const user = userEvent.setup();
    const { port } = await mount();
    await input();
    await user.type(field('Organism Name'), '!');
    await user.click(again());
    await user.click((await question()).getByRole('button', { name: 'Cancel' }));
    await questionGone();
    expect(again()).toHaveFocus();
    expect(field('Organism Name')).toHaveValue('Seeds!');
    expect(port).not.toHaveBeenCalled();
    expect(events()).toEqual([]);

    await user.click(again());
    await user.click((await question()).getByRole('button', { name: 'Replace' }));
    await questionGone();
    expect(again()).toHaveFocus();
    await rebuilt();
    expect(port).toHaveBeenCalledTimes(1);
    expect(field('Organism Name')).toHaveValue('Statue');
    expect(events()).toEqual(['ai/use/describe']);

    // The new draft is the one to compare with: nothing to ask about.
    await user.click(again());
    await waitFor(() => expect(port).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog', { name: 'Replace this draft?' })).toBeNull();
  });

  it('a failure leaves the draft, and says so in its turn', async () => {
    const user = userEvent.setup();
    const { reportBudgetExhausted } = await mount(async () => ({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 60,
    }));
    await input();
    await user.click(again());
    await waitFor(() => expect(log()).toHaveTextContent('resting until tomorrow.'));
    expect(log()).not.toHaveTextContent('Rebuilding');
    expect(field('Organism Name')).toHaveValue('Seeds');
    expect(field('Description')).toHaveValue(PROMPT);
    expect(reportBudgetExhausted).toHaveBeenCalledWith(60);
  });

  it('while it runs every other ✨ waits, and what is typed is replaced', async () => {
    const user = userEvent.setup();
    let answer: (result: Answer) => void = () => {};
    const { port } = await mount(() => new Promise((resolve) => (answer = resolve)));
    await input();
    await user.dblClick(again());
    for (const name of ['✨ Try again', 'Suggest names', '✨ Explain this organism']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription('✨ AI is working…');
    }
    await waitFor(() => expect(port).toHaveBeenCalledTimes(1));
    await user.type(field('Organism Name'), ' typed');
    answer(SECOND);
    await rebuilt();
    expect(field('Organism Name')).toHaveValue('Statue');
    expect(again()).not.toHaveAttribute('aria-disabled');
  });

  it('counts a mismatch and shows its note', async () => {
    const user = userEvent.setup();
    const claiming: Answer = {
      outcome: 'ok',
      result: describeResultFrom(createSeedsOrganism(), [{ fact: 'maxAge', value: 5 }]),
    };
    const { port } = await mount(async () => claiming);
    await input();
    await user.click(again());
    await waitFor(() => expect(log()).toHaveTextContent('This one may not behave'));
    expect(port).toHaveBeenCalledTimes(2);
    expect(events()).toEqual(['ai/use/describe', 'ai/mismatch/describe']);
  });

  it('after a Save goes on saving the same organism, and is kept once', async () => {
    const user = userEvent.setup();
    const { save } = await mount();
    await input();
    const saveButton = screen.getByRole('button', { name: 'Save' });
    await user.click(saveButton);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(saveButton).toBeEnabled());
    await user.click(again());
    await rebuilt();
    await user.click(saveButton);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]![0]).toMatchObject({
      id: save.mock.calls[0]![0].id,
      name: 'Statue',
    });
    expect(events()).toEqual(['ai/kept/describe', 'ai/use/describe']);
  });

  it('a session that was not opened from a description has no input', async () => {
    const user = userEvent.setup();
    await mount(undefined, { plain: true });
    await user.click(screen.getByRole('tab', { name: '✨ AI' }));
    await screen.findByRole('log');
    expect(screen.queryByRole('textbox', { name: 'Your description' })).toBeNull();
    expect(screen.queryByRole('button', { name: '✨ Try again' })).toBeNull();
  });
});
