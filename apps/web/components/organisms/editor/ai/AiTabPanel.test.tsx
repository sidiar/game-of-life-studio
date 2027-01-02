import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { TaggedSentence } from '@gol/designer';
import type { AiTurn, AiTurnContent, DraftReport } from '@/lib/designer/aiSession';
import type { DesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import AiTabPanel, { type AiTabPanelProps } from './AiTabPanel';

const AVAILABLE: DesignerAvailability = {
  status: { status: 'available' },
  reportBudgetExhausted: vi.fn(),
};
const UNAVAILABLE: DesignerAvailability = {
  status: { status: 'unavailable' },
  reportBudgetExhausted: vi.fn(),
};
const EMPTY = 'AI can explain how this organism behaves or suggest names for it.';

const TURNS: readonly AiTurn[] = [
  {
    id: 'a',
    from: 'user',
    label: 'You · ✨ Suggest names',
    content: { kind: 'text', text: 'Suggest five names' },
  },
  {
    id: 'b',
    from: 'ai',
    label: '✨ AI',
    content: { kind: 'failure', action: 'names', outcome: 'rate_limited' },
  },
  {
    id: 'c',
    from: 'ai',
    label: '✨ AI',
    content: { kind: 'progress', text: 'Thinking of names' },
  },
];

const namesTurn = (names: string[]): AiTurn => ({
  id: 'n',
  from: 'ai',
  label: '✨ AI · names',
  content: { kind: 'names', names },
});

/** Inside a tab panel, which is what scrolls. */
const panel = (props: Partial<AiTabPanelProps> = {}) => (
  <div role="tabpanel" aria-label="✨ AI" tabIndex={0}>
    <AiTabPanel
      availability={AVAILABLE}
      turns={[]}
      active
      suggestNames={{ block: null, onRequest: vi.fn() }}
      onPickName={vi.fn()}
      currentName=""
      explain={{ block: null, onRequest: vi.fn() }}
      onUseAsDescription={vi.fn()}
      onTryInPreview={vi.fn()}
      onShowRule={vi.fn()}
      currentDescription=""
      isSaving={false}
      ruleNumbers={new Map()}
      ruleChecks={null}
      {...props}
    />
  </div>
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AiTabPanel', () => {
  it.each([[AVAILABLE], [{ ...AVAILABLE, status: null }]])(
    'with no turns says what the tab does, with no reason and its two shortcuts (%o)',
    (availability) => {
      render(panel({ availability }));
      expect(screen.getByText(EMPTY)).toBeInTheDocument();
      expect(screen.getByText(/This history is cleared when you close/)).toBeInTheDocument();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
        '✨ Explain this organism',
        '✨ Suggest names',
      ]);
    },
  );

  it('says why it is unavailable in a live region that was there before', () => {
    const { rerender } = render(panel());
    const region = screen.getByRole('status');
    rerender(panel({ availability: UNAVAILABLE }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('The AI designer is resting right now.');
    expect(region).toHaveTextContent(
      'You can still build organisms by hand. If it stays this way, save your organism, then reload the page.',
    );
    rerender(panel());
    expect(region).toBeEmptyDOMElement();
  });

  it('lists the turns newest last, in a log that was there before the first one', () => {
    const { rerender } = render(panel());
    const log = screen.getByRole('log', { name: 'AI results' });
    rerender(panel({ turns: TURNS }));
    expect(screen.getByRole('log', { name: 'AI results' })).toBe(log);
    expect(
      within(log)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'You · ✨ Suggest namesSuggest five names',
      "✨ AIYou've designed a lot. Take a break and try again in a few minutes.",
      '✨ AIThinking of names',
    ]);
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it('scrolls to the end when a turn is added, and for one added while hidden, when it shows', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(500);
    const { rerender } = render(panel({ turns: TURNS.slice(0, 1) }));
    const scroller = screen.getByRole('tabpanel');
    expect(scroller.scrollTop).toBe(500);

    // The user scrolled back: a turn that settles, or a tab switch, does not move them.
    scroller.scrollTop = 20;
    rerender(panel({ turns: [{ ...(TURNS[0] as AiTurn), label: 'Edited' }], active: false }));
    rerender(panel({ turns: TURNS.slice(0, 1) }));
    expect(scroller.scrollTop).toBe(20);

    rerender(panel({ turns: TURNS, active: false }));
    expect(scroller.scrollTop).toBe(20);
    rerender(panel({ turns: TURNS }));
    expect(scroller.scrollTop).toBe(500);
  });

  it('scrolls to a turn that settles in place, unless the user scrolled back (Story 8.8)', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100);
    const progress = (id: string): AiTurn => ({
      id,
      from: 'ai',
      label: '✨ AI',
      content: { kind: 'progress', text: 'Thinking of names…' },
    });
    const { rerender } = render(panel({ turns: [progress('n')] }));
    const scroller = screen.getByRole('tabpanel');
    const scrollTo = (top: number) => {
      scroller.scrollTop = top;
      fireEvent.scroll(scroller);
    };

    // Within 8px of the end (500 - 100).
    scrollTo(392);
    rerender(panel({ turns: [namesTurn(['Reef'])] }));
    expect(scroller.scrollTop).toBe(500);

    // Further back: a turn that settles does not move them, not even after a switch of tabs. The
    // same turns each time, as the session's state is: a new content object is a turn that settled.
    rerender(panel({ turns: [progress('n')] }));
    scrollTo(391);
    const seen = [namesTurn(['Reef'])];
    rerender(panel({ turns: seen }));
    expect(scroller.scrollTop).toBe(391);
    rerender(panel({ turns: seen, active: false }));
    rerender(panel({ turns: seen }));
    expect(scroller.scrollTop).toBe(391);

    // One that settles while the tab is hidden is the new result the tab is opened for.
    rerender(panel({ turns: seen, active: false }));
    const settled = [namesTurn(['Fan'])];
    rerender(panel({ turns: settled, active: false }));
    expect(scroller.scrollTop).toBe(391);
    rerender(panel({ turns: settled }));
    expect(scroller.scrollTop).toBe(500);
  });

  it.each([
    ['suggestNames', '✨ Suggest names'],
    ['explain', '✨ Explain this organism'],
  ])('the %s shortcut asks, and the focus stays in the tab it leaves', async (prop, name) => {
    const onRequest = vi.fn();
    render(panel({ [prop]: { block: null, onRequest } }));
    await userEvent.click(screen.getByRole('button', { name }));
    expect(onRequest).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tabpanel')).toHaveFocus();
  });

  it('the shortcut is disabled with the reason it is given, and is gone once there are turns', () => {
    const suggestNames = {
      block: { kind: 'size', block: 'too_many_rules' },
      onRequest: vi.fn(),
    } as const;
    const { rerender } = render(panel({ suggestNames }));
    const shortcut = screen.getByRole('button', { name: '✨ Suggest names' });
    expect(shortcut).toHaveAttribute('aria-disabled', 'true');
    expect(shortcut).toHaveAccessibleDescription(
      'This organism has too many rules for the AI designer',
    );
    rerender(panel({ suggestNames, turns: TURNS }));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lists names to pick, as text, and marks the one the Name field holds', async () => {
    const onPickName = vi.fn();
    const names = ['Reef', '<b>Fan</b>'];
    const { rerender } = render(panel({ turns: [namesTurn(names)], onPickName }));
    const picks = () => screen.getAllByRole('button');
    expect(picks().map((pick) => pick.textContent)).toEqual(names);
    expect(picks().map((pick) => pick.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    await userEvent.click(screen.getByRole('button', { name: '<b>Fan</b>' }));
    expect(onPickName.mock.calls).toEqual([['n', '<b>Fan</b>']]);

    rerender(panel({ turns: [namesTurn(names)], currentName: 'Reef' }));
    expect(screen.getByRole('button', { pressed: true })).toHaveAccessibleName('Reef');
    expect(screen.getByText('✓ in Name')).toBeInTheDocument();
    // Typed over: the mark goes by itself.
    rerender(panel({ turns: [namesTurn(names)], currentName: 'Reefs' }));
    expect(screen.queryByRole('button', { pressed: true })).toBeNull();
  });

  it('says so when every returned name was hidden', () => {
    render(panel({ turns: [namesTurn([])] }));
    expect(screen.getByText('No new names this time. Ask again.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  describe('an explanation (Story 8.13)', () => {
    type Content = Extract<AiTurnContent, { kind: 'explanation' }>;
    const explained = (
      explanation: Content['explanation'],
      warnings: Content['warnings'] = [],
    ): AiTurn[] => [
      {
        id: 'e',
        from: 'ai',
        label: '✨ AI',
        content: { kind: 'explanation', warnings, explanation },
      },
    ];
    const SHADOWED = { warning: 'shadowedByDie' as const, ruleIds: ['s', 'gone'] };
    const NUMBERS = new Map([
      ['d', 1],
      ['s', 2],
    ]);
    const SENTENCES: TaggedSentence[] = [
      {
        text: 'It <b>grows</b>.',
        tag: { kind: 'fact', fact: 'trend', run: 'solo', value: 'grows' },
      },
      { text: 'It dies.', tag: { kind: 'rule', ruleId: 'd' } },
      { text: 'It is shadowed.', tag: { kind: 'warning', ...SHADOWED } },
      { text: 'Unused.', tag: { kind: 'fact', fact: 'neverFired', value: ['s'] } },
    ];
    const log = () => screen.getByRole('log');

    it('shows the warnings while it runs, with a button per rule that is still there', async () => {
      const onShowRule = vi.fn();
      const turns = explained({ state: 'running' }, [SHADOWED]);
      render(panel({ turns, ruleNumbers: NUMBERS, onShowRule }));
      expect(log()).toHaveTextContent('shadowedByDieThis Survive rule never applies');
      expect(log()).toHaveTextContent('Rule 2, a removed rule');
      expect(log()).toHaveTextContent('Running 3 test dishes, then explaining…');
      expect(log()).not.toHaveTextContent('gone');
      await userEvent.click(screen.getByRole('button', { name: 'Rule 2' }));
      expect(onShowRule.mock.calls).toEqual([['s']]);
    });

    it('shows each sentence as text, with its chip', () => {
      render(
        panel({ turns: explained({ state: 'done', sentences: SENTENCES }), ruleNumbers: NUMBERS }),
      );
      expect(
        within(log())
          .getAllByRole('listitem')
          .slice(1)
          .map((item) => item.textContent.replace(/\s+/g, ' ')),
      ).toEqual([
        'It <b>grows</b>. trend: grows',
        'It dies. Rule 1',
        'It is shadowed. shadowedByDie Rule 2, a removed rule',
        'Unused. neverFired Rule 2',
      ]);
      expect(log()).not.toHaveTextContent('Rule checks found no problems.');
    });

    it('offers the description and the preview, and marks the description it equals', async () => {
      const onUseAsDescription = vi.fn();
      const onTryInPreview = vi.fn();
      const turns = explained({ state: 'done', sentences: SENTENCES.slice(1, 3) });
      const props = { turns, ruleNumbers: NUMBERS, onUseAsDescription, onTryInPreview };
      const { rerender } = render(panel(props));
      const use = screen.getByRole('button', { name: 'Use as description' });
      expect(use).toHaveAttribute('aria-pressed', 'false');
      expect(use).not.toHaveAccessibleDescription();
      await userEvent.click(use);
      expect(onUseAsDescription.mock.calls).toEqual([['e']]);
      await userEvent.click(screen.getByRole('button', { name: 'Try it in Preview' }));
      expect(onTryInPreview).toHaveBeenCalledTimes(1);

      rerender(panel({ ...props, currentDescription: 'It dies. It is shadowed.' }));
      expect(screen.getByRole('button', { pressed: true })).toBe(use);
      expect(use).toHaveAccessibleName('Use as description');
      expect(use).toHaveTextContent('✓ in Description');
    });

    const long = (length: number, count: number) =>
      Array.from({ length: count }, () => ({ ...SENTENCES[1]!, text: 'x'.repeat(length) }));
    it.each([
      ['Only the first 2 of 3 sentences fit in a description.', long(100, 3), false],
      ['Only the first sentence fits in a description.', long(200, 2), false],
      ['The first sentence is too long for a description.', long(281, 1), true],
    ])('says it before the click: %s', async (note, sentences, disabled) => {
      const onUseAsDescription = vi.fn();
      render(panel({ turns: explained({ state: 'done', sentences }), onUseAsDescription }));
      expect(screen.getByText(note)).toBeInTheDocument();
      const use = screen.getByRole('button', { name: 'Use as description' });
      expect(use).toHaveAccessibleDescription(note);
      expect(use.getAttribute('aria-disabled')).toBe(disabled ? 'true' : null);
      await userEvent.click(use);
      expect(onUseAsDescription).toHaveBeenCalledTimes(disabled ? 0 : 1);
    });

    it.each([
      ['alone', SENTENCES, ''],
      ['after the note', long(100, 3), 'Only the first 2 of 3 sentences fit in a description. '],
    ])(
      'while a save runs it is disabled with the reason, %s, and keeps its node',
      async (_label, sentences, note) => {
        const onUseAsDescription = vi.fn();
        const props = { turns: explained({ state: 'done', sentences }), onUseAsDescription };
        const { rerender } = render(panel(props));
        const use = screen.getByRole('button', { name: 'Use as description' });
        rerender(panel({ ...props, isSaving: true }));
        expect(screen.getByRole('button', { name: 'Use as description' })).toBe(use);
        expect(use).toHaveAttribute('aria-disabled', 'true');
        expect(use).toHaveAccessibleDescription(`${note}Wait until the organism is saved.`);
        // Not in the log's readable text, which would announce it on every save.
        expect(screen.getByText('Wait until the organism is saved.')).not.toBeVisible();
        await userEvent.click(use);
        expect(onUseAsDescription).not.toHaveBeenCalled();
        // Drawn inside the log, and hidden from it: the description above is what is read.
        const tooltip = await screen.findByRole('tooltip', { hidden: true });
        expect(tooltip).toHaveTextContent('Wait until the organism is saved.');
        expect(tooltip).toBeVisible();
        expect(screen.getByRole('log')).toContainElement(tooltip);
        expect(tooltip).toHaveAttribute('aria-hidden', 'true');
        rerender(panel({ ...props, isSaving: false }));
        expect(use).not.toHaveAttribute('aria-disabled');
        await userEvent.click(use);
        expect(onUseAsDescription).toHaveBeenCalledTimes(1);
      },
    );

    it('without an explanation, says whether the checks found anything, if they ran', () => {
      const failed = { state: 'failed', outcome: 'invalid_output' } as const;
      const { rerender } = render(panel({ turns: explained(failed, []) }));
      expect(log()).toHaveTextContent('Rule checks found no problems.');
      expect(log()).toHaveTextContent("I couldn't explain this one. Try again.");
      // An answer that was refused draws nothing from its tags.
      expect(log().querySelector('[data-chip]')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Use as description' })).toBeNull();
      rerender(panel({ turns: explained(failed, null) }));
      expect(log()).not.toHaveTextContent('Rule checks');
      rerender(panel({ turns: explained({ state: 'not_sent' }, [SHADOWED]) }));
      expect(log()).toHaveTextContent(
        /because Die rules run before Survive rules\..*This organism is too large for the AI designer/,
      );
    });

    it('shows the standing rule checks outside the log', () => {
      const reason = 'Off.';
      const { rerender } = render(panel({ ruleChecks: { state: 'loading', reason } }));
      const section = screen.getByRole('region', { name: 'Rule checks · no AI needed' });
      expect(section).toHaveTextContent('✨ Explain is off: Off.');
      expect(log()).toBeEmptyDOMElement();
      rerender(panel({ ruleChecks: { state: 'failed', reason } }));
      expect(section).toHaveTextContent('The rule checks could not be loaded.');
      rerender(panel({ ruleChecks: { state: 'unfinished', reason } }));
      expect(section).toHaveTextContent(
        '✨ Explain is off: Off.Finish the rules that have errors to check them.',
      );
      rerender(panel({ ruleChecks: { state: 'ready', reason, warnings: [] } }));
      expect(section).toHaveTextContent('Rule checks found no problems.');
      rerender(
        panel({
          ruleChecks: { state: 'ready', reason, warnings: [SHADOWED] },
          ruleNumbers: NUMBERS,
        }),
      );
      expect(within(section).getByRole('button', { name: 'Rule 2' })).toBeInTheDocument();
    });

    it('has no axe violations', async () => {
      const { container } = render(
        panel({
          turns: explained({ state: 'done', sentences: SENTENCES }, [SHADOWED]),
          ruleNumbers: NUMBERS,
          ruleChecks: { state: 'ready', reason: 'Off.', warnings: [SHADOWED] },
        }),
      );
      expect((await axe(container)).violations).toEqual([]);
    });
  });

  it.each([
    ['empty', {}],
    ['with names', { turns: [namesTurn(['Reef', 'Fan'])], currentName: 'Reef' }],
    ['unavailable', { availability: UNAVAILABLE }],
    ['with turns', { turns: TURNS }],
  ])('has no axe violations: %s', async (_label, props) => {
    const { container } = render(panel(props));
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('AiTabPanel: a generated draft (Story 8.17)', () => {
  const draftTurn = (report: Partial<DraftReport> = {}): AiTurn => ({
    id: 'd',
    from: 'ai',
    label: '✨ AI · draft',
    content: {
      kind: 'draft',
      report: {
        name: 'Quiet Pair',
        ruleCount: 3,
        claims: [
          { fact: 'trend', value: 'stable' },
          { fact: 'maxAge', value: 5 },
        ],
        mismatches: [],
        ...report,
      },
    },
  });
  const chips = () =>
    [...document.querySelectorAll('[data-chip="claim"]')].map(({ textContent }) => textContent);
  const note = () => document.querySelector('[data-mismatch-note]');

  it('shows a chip for each claim, and no note when all of them match', async () => {
    const onTryInPreview = vi.fn();
    const { container } = render(panel({ turns: [draftTurn()], onTryInPreview }));
    expect(screen.getByRole('log')).toHaveTextContent('I built “Quiet Pair” with 3 rules.');
    expect(chips()).toEqual(['trend: stable ✓', 'maxAge: 5 ✓']);
    expect(note()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try it in Preview' }));
    expect(onTryInPreview).toHaveBeenCalledTimes(1);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('names the measured trait in a note when one does not (CAP-3)', () => {
    const mismatches = [{ fact: 'trend', claimed: 'stable', measured: 'dies_out' }] as const;
    render(panel({ turns: [draftTurn({ mismatches })] }));
    expect(chips()).toEqual(['trend: intended stable · measured dies_out', 'maxAge: 5 ✓']);
    expect(note()).toHaveTextContent('it dies out. You can keep it, tweak it, or try again.');
  });

  it('with no claims shows no chips', () => {
    render(panel({ turns: [draftTurn({ claims: [] })] }));
    expect(chips()).toEqual([]);
  });

  it('says what a changed draft is, with no chips', () => {
    const turn = draftTurn();
    render(
      panel({
        turns: [{ ...turn, content: { ...turn.content, refined: true } } as typeof turn],
      }),
    );
    expect(screen.getByRole('log')).toHaveTextContent('I changed “');
    expect(screen.getByRole('log')).toHaveTextContent('Nothing is saved until you click Save.');
    expect(screen.getByRole('button', { name: /Try it in Preview/ })).toBeInTheDocument();
  });
  it('has a prompt input only when it is given one', async () => {
    const describeInput = {
      prompt: 'a reef',
      block: null,
      onPromptChange: vi.fn(),
      onTryAgain: vi.fn(),
    };
    const { rerender, container } = render(panel({ turns: [draftTurn()] }));
    expect(screen.queryByRole('textbox')).toBeNull();
    rerender(panel({ turns: [draftTurn()], describe: describeInput }));
    const disclosure = screen.getByRole('button', { name: 'Start over from your description' });
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(disclosure);
    expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    const input = screen.getByRole('textbox', { name: 'Your description' });
    expect(input).toHaveValue('a reef');
    expect(input).toHaveAttribute('maxlength', '280');
    await userEvent.type(input, '!');
    expect(describeInput.onPromptChange).toHaveBeenCalledWith('a reef!');
    const again = screen.getByRole('button', { name: '✨ Try again' });
    expect(again).toHaveAttribute('data-try-again');
    await userEvent.click(again);
    expect(describeInput.onTryAgain).toHaveBeenCalledTimes(1);
    expect((await axe(container)).violations).toEqual([]);

    // Nothing to send: off, and the empty box is the reason.
    rerender(
      panel({
        turns: [draftTurn()],
        describe: { ...describeInput, prompt: '', block: { kind: 'no_prompt' } },
      }),
    );
    expect(again).toHaveAttribute('aria-disabled', 'true');
    expect(again).not.toHaveAttribute('aria-describedby');
    await userEvent.click(again);
    expect(describeInput.onTryAgain).toHaveBeenCalledTimes(1);
  });
});

describe('AiTabPanel: a follow-up (Story 8.18)', () => {
  const view = (over: Partial<NonNullable<AiTabPanelProps['refine']>> = {}) => ({
    text: 'slower',
    block: null,
    onTextChange: vi.fn(),
    onSend: vi.fn(),
    ...over,
  });

  it('has a labelled box and a button, only when it is given them', async () => {
    const refine = view();
    const { container, rerender } = render(panel({ turns: [] }));
    expect(screen.queryByRole('textbox', { name: 'What should change?' })).toBeNull();
    rerender(panel({ turns: [], refine }));
    const box = screen.getByRole('textbox', { name: 'What should change?' });
    expect(box).toHaveValue('slower');
    expect(box).toHaveAttribute('maxlength', '280');
    expect(box).toHaveAttribute('placeholder', 'For example: make it spread slower');
    const button = screen.getByRole('button', { name: '✨ Change it' });
    expect(button).toHaveAttribute('data-refine');
    await userEvent.click(button);
    expect(refine.onSend).toHaveBeenCalledTimes(1);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('sends on Enter, and not on Shift+Enter, a held key or an input method’s Enter', () => {
    const refine = view();
    render(panel({ turns: [], refine }));
    const box = screen.getByRole('textbox', { name: 'What should change?' });
    expect(fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: 'Enter', isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 })).toBe(true);
    expect(fireEvent.keyDown(box, { key: 'Enter', repeat: true })).toBe(false);
    expect(refine.onSend).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false);
    expect(refine.onSend).toHaveBeenCalledTimes(1);
  });
});
