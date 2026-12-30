import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  WIRE_FAILURE_OUTCOMES,
  type DesignerFailureOutcome,
  type DesignerResult,
  type DesignerStatus,
  type ExplainInput,
  type ExplainOutput,
} from '@gol/designer';
import { MAX_ORGANISM_DESCRIPTION_LENGTH, type Organism } from '@gol/domain';
import {
  CONWAYS_CLASSIC,
  createFakeDesigner,
  createFakeRepositories,
  createShadowedOrganism,
  faithfulExplanation,
} from '@gol/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { failureMessage } from '@/lib/designer/designerCopy';
import { descriptionFromExplanation } from '@/lib/designer/explanationText';
import { useDesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import OrganismEditorModal from './OrganismEditorModal';

// The real fact runner: seconds of work under coverage on a busy machine, against a default of 5 s.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });

/** ✨ Explain through the modal: the real hook, fact runner and rule checks, and a fake port (Story 8.13). */

vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));

const SHADOWED = createShadowedOrganism();
const SHADOWED_SENTENCE = /This Survive rule never applies: a Die rule removes those cells first/;
type Answer = DesignerResult<ExplainOutput>;
type EditorProps = Parameters<typeof OrganismEditorModal>[0];

function Page(props: Omit<EditorProps, 'availability'>) {
  const availability = useDesignerAvailability(props.designer, { library: false, editor: true });
  return <OrganismEditorModal availability={availability} {...props} />;
}

function mount(
  organism: Organism | null,
  {
    status = { status: 'available' },
    answer = (input) => ({ outcome: 'ok', result: faithfulExplanation(input) }),
  }: { status?: DesignerStatus; answer?: (input: ExplainInput) => Answer | Promise<Answer> } = {},
) {
  const library = organism === null ? [] : [organism];
  const { organisms } = createFakeRepositories({ organisms: library });
  const save = vi.spyOn(organisms, 'save');
  const explain = vi.fn(async (input: ExplainInput) => answer(input));
  render(
    <Page
      designer={{ ...createFakeDesigner({ statusFallback: status }), explain }}
      open
      origin="library"
      organism={organism}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      library={library}
      battleSummaries={[]}
      organisms={organisms}
      onRequestDelete={vi.fn()}
    />,
  );
  return { save, explain };
}

const events = () => vi.mocked(countAiEvent).mock.calls.map(([path]) => path);
const trigger = () => screen.getByRole('button', { name: '✨ Explain this organism' });
const nameTrigger = () => screen.getByRole('button', { name: 'Suggest names' });
const description = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Description' });
const log = () => screen.findByRole('log', { name: 'AI results' });
const use = () => screen.findByRole('button', { name: 'Use as description' });
const standing = () => screen.findByRole('region', { name: 'Rule checks · no AI needed' });

beforeEach(() => {
  vi.mocked(countAiEvent).mockClear();
});

describe('✨ Explain in the Editor', () => {
  it('shows the warnings and a chip for each tag (AC1), from the control above Delete', async () => {
    const user = userEvent.setup();
    const { explain } = mount(SHADOWED);
    expect(
      trigger().compareDocumentPosition(screen.getByRole('button', { name: 'Delete Organism' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await user.click(trigger());
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('✨ AI');
    await use();
    const results = await log();
    expect(results).toHaveTextContent('What will “Shadowed” actually do?');
    expect(results).toHaveTextContent(SHADOWED_SENTENCE);
    const { sentences } = faithfulExplanation(explain.mock.calls[0]![0]);
    expect(results.querySelectorAll('[data-chip]')).toHaveLength(sentences.length);
    expect(events()).toEqual(['ai/use/explain']);
  });

  it('the empty tab’s shortcut is the same action, and counts the same event', async () => {
    const user = userEvent.setup();
    const { explain } = mount(SHADOWED);
    await user.click(screen.getByRole('tab', { name: '✨ AI' }));
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: '✨ Explain this organism' })).toHaveLength(2),
    );
    await user.click(screen.getAllByRole('button', { name: '✨ Explain this organism' })[1]!);
    await use();
    expect(explain).toHaveBeenCalledTimes(1);
    expect(events()).toEqual(['ai/use/explain']);
  });

  it('while it runs every ✨ is off, and the name can still be typed', async () => {
    const user = userEvent.setup();
    let answer: (result: Answer) => void = () => {};
    const { explain } = mount(SHADOWED, {
      answer: () => new Promise((resolve) => (answer = resolve)),
    });
    await user.click(trigger());
    for (const control of [trigger(), nameTrigger()]) {
      expect(control).toHaveAttribute('aria-disabled', 'true');
      expect(control).toHaveAccessibleDescription('✨ AI is working…');
    }
    await user.type(screen.getByRole('textbox', { name: 'Organism Name' }), '!');
    expect(screen.getByRole('textbox', { name: 'Organism Name' })).toHaveValue('Shadowed!');
    await within(await log()).findByText(SHADOWED_SENTENCE);
    await waitFor(() => expect(explain).toHaveBeenCalled());
    answer({ outcome: 'timeout' });
    await waitFor(() => expect(trigger()).not.toHaveAttribute('aria-disabled'));
    expect(nameTrigger()).not.toHaveAttribute('aria-disabled');
  });

  it('without rules it is off with the reason, and Suggest names is not (AC2)', async () => {
    const user = userEvent.setup();
    const { explain } = mount(null);
    expect(trigger()).toHaveAttribute('aria-disabled', 'true');
    expect(trigger()).toHaveAccessibleDescription(
      "Add a rule first: there's nothing to explain yet.",
    );
    expect(nameTrigger()).not.toHaveAttribute('aria-disabled');
    await user.click(trigger());
    await user.click(screen.getAllByRole('button', { name: '+ Add Rule' })[0]!);
    expect(trigger()).toHaveAccessibleDescription(
      'Finish or remove the rules that have errors first.',
    );
    expect(explain).not.toHaveBeenCalled();
    expect(events()).toEqual([]);
  });

  it('a rule button shows the rule: its card in view, its Summary focused', async () => {
    const user = userEvent.setup();
    // jsdom has no layout, and no `scrollIntoView`.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    mount(SHADOWED);
    await user.click(trigger());
    await use();
    const warning = (await log()).querySelector<HTMLElement>('[data-warning="shadowedByDie"]')!;
    await user.click(within(warning).getByRole('button', { name: 'Rule 2' }));
    const card = document.querySelector('[data-rule-id="fact-rule-shadowed-survive"]')!;
    expect(scrollIntoView.mock.contexts).toEqual([card]);
    expect(card.querySelector('[data-rule-summary]')).toHaveFocus();
  });

  it('Try it in Preview shows the tab and moves the focus to it (AC7)', async () => {
    const user = userEvent.setup();
    mount(SHADOWED);
    await user.click(trigger());
    await use();
    await user.click(screen.getByRole('button', { name: 'Try it in Preview' }));
    const preview = screen.getByRole('tab', { name: 'Preview & Test' });
    expect(preview).toHaveAttribute('aria-selected', 'true');
    expect(preview).toHaveFocus();
  });
});

describe('Use as description (AC5, E7)', () => {
  it('fills an empty description at once, unsaved, and leaves the rules', async () => {
    const user = userEvent.setup();
    const { save, explain } = mount(SHADOWED);
    await user.click(trigger());
    await user.click(await use());
    const { sentences } = faithfulExplanation(explain.mock.calls[0]![0]);
    const taken = descriptionFromExplanation(sentences)!;
    expect(description()).toHaveValue(taken.text);
    expect(description().value.length).toBeLessThanOrEqual(MAX_ORGANISM_DESCRIPTION_LENGTH);
    expect(await log()).toHaveTextContent(
      `Only the first ${taken.used} of ${taken.total} sentences fit in a description.`,
    );
    expect(await use()).toHaveAttribute('aria-pressed', 'true');
    // The same text again: nothing to replace, and no second kept result.
    await user.click(await use());
    expect(screen.queryByRole('dialog', { name: 'Replace description?' })).toBeNull();
    expect(events()).toEqual(['ai/use/explain', 'ai/kept/explain']);
    expect(save).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const saved = save.mock.calls[0]![0];
    expect(saved.description).toBe(taken.text);
    expect(
      saved.survivalRules.map(({ id, conditions, payload }) => [id, conditions, payload]),
    ).toEqual(
      SHADOWED.survivalRules.map(({ id, conditions, payload }) => [id, conditions, payload]),
    );
  });

  it('asks before it replaces one: Cancel leaves it, Replace sets it', async () => {
    const user = userEvent.setup();
    mount({ ...SHADOWED, description: 'Mine.' });
    await user.click(trigger());
    const button = await use();
    const dialog = async () => {
      const found = await screen.findByRole('dialog', { name: 'Replace description?' });
      await waitFor(() => expect(found).toHaveAttribute('data-entered', ''));
      return found;
    };
    const closed = () =>
      waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Replace description?' })).toBeNull(),
      );

    await user.click(button);
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Cancel' }));
    await closed();
    expect(description()).toHaveValue('Mine.');
    expect(button).toHaveFocus();
    expect(events()).toEqual(['ai/use/explain']);

    await user.click(button);
    const replace = within(await dialog()).getByRole('button', { name: 'Replace' });
    await user.click(replace);
    await closed();
    expect(description().value).toMatch(/^This is how the size of its population/);
    expect(button).toHaveFocus();
    expect(events()).toEqual(['ai/use/explain', 'ai/kept/explain']);
  });
});

describe('Use as description while a save runs', () => {
  it.each([
    ['an empty description', SHADOWED, ''],
    ['a description', { ...SHADOWED, description: 'Mine.' }, 'Mine.'],
  ])('%s: disabled with the reason, and nothing is written or asked', async (_l, organism, was) => {
    const user = userEvent.setup();
    const { save } = mount(organism);
    await user.click(trigger());
    const button = await use();
    let saved = () => {};
    save.mockReturnValueOnce(new Promise<void>((resolve) => (saved = resolve)));
    await user.type(screen.getByRole('textbox', { name: 'Organism Name' }), '!');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(/Wait until the organism is saved\.$/);
    await user.click(button);
    expect(description()).toHaveValue(was);
    expect(screen.queryByRole('dialog', { name: 'Replace description?' })).toBeNull();
    expect(events()).toEqual(['ai/use/explain']);
    saved();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
  });
});

describe('without an explanation (AC3, AC8, E9)', () => {
  it.each(WIRE_FAILURE_OUTCOMES)(
    '%s: says so under the warning, leaves the description, and the Editor still saves',
    async (outcome: DesignerFailureOutcome) => {
      const user = userEvent.setup();
      const { save } = mount(
        { ...SHADOWED, description: 'Mine.' },
        { answer: () => ({ outcome, retryAfterSeconds: 60 }) },
      );
      await user.click(trigger());
      const message = await within(await log()).findByText(failureMessage('explain', outcome, 60));
      const warning = within(await log()).getByText(SHADOWED_SENTENCE);
      expect(warning.compareDocumentPosition(message)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(description()).toHaveValue('Mine.');
      if (outcome === 'budget_exhausted') {
        expect(trigger()).toHaveAttribute('aria-disabled', 'true');
      } else {
        expect(trigger()).not.toHaveAttribute('aria-disabled');
      }
      await user.type(description(), '!');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      expect(save.mock.calls[0]![0].description).toBe('Mine.!');
    },
  );

  const [die] = SHADOWED.survivalRules;
  const tooMany: Organism = {
    ...SHADOWED,
    survivalRules: [
      ...SHADOWED.survivalRules,
      ...Array.from({ length: 48 }, (_, i) => ({ ...die!, id: `more-${i}` })),
    ],
  };
  it.each<[string, Organism, DesignerStatus, string]>([
    ['unavailable', SHADOWED, { status: 'unavailable' }, 'The AI designer is resting right now.'],
    ['not configured', SHADOWED, { status: 'not_configured' }, "✨ AI isn't set up in this build."],
    [
      'too large to send',
      tooMany,
      { status: 'available' },
      'This organism has too many rules for the AI designer',
    ],
  ])(
    '%s: the tab shows the rule checks by themselves',
    async (_label, organism, status, reason) => {
      const user = userEvent.setup();
      const { explain } = mount(organism, { status });
      await waitFor(() => expect(trigger()).toHaveAccessibleDescription(reason));
      await user.click(screen.getByRole('tab', { name: '✨ AI' }));
      const section = await standing();
      expect(section).toHaveTextContent(`✨ Explain is off: ${reason}`);
      await within(section).findAllByText(SHADOWED_SENTENCE);
      expect(explain).not.toHaveBeenCalled();
    },
  );

  it('nothing found is said, and the checks follow the rules', async () => {
    const user = userEvent.setup();
    mount(CONWAYS_CLASSIC, { status: { status: 'unavailable' } });
    await waitFor(() => expect(trigger()).toHaveAttribute('aria-disabled', 'true'));
    await user.click(screen.getByRole('tab', { name: '✨ AI' }));
    const section = await standing();
    expect(await within(section).findByText('Rule checks found no problems.')).toBeInTheDocument();
    // The Born rule becomes a Die rule.
    const actions = screen.getAllByRole('combobox', { name: /action/i });
    const born = actions.find((select) => (select as HTMLSelectElement).value === 'born')!;
    await user.selectOptions(born, 'die');
    expect(await within(section).findByText(/This organism has no Born rule/)).toBeInTheDocument();
    // A rule that is not finished: the section and its reason stay.
    await user.click(screen.getAllByRole('button', { name: '+ Add Rule' })[0]!);
    expect(await standing()).toHaveTextContent(
      '✨ Explain is off: The AI designer is resting right now.Finish the rules that have errors to check them.',
    );
  });
});
