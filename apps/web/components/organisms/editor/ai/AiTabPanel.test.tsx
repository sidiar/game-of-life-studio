import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { AiTurn } from '@/lib/designer/aiSession';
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
  { id: 'b', from: 'ai', label: '✨ AI', content: { kind: 'failure', outcome: 'rate_limited' } },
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
      {...props}
    />
  </div>
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AiTabPanel', () => {
  it.each([[AVAILABLE], [{ ...AVAILABLE, status: null }]])(
    'with no turns says what the tab does, with no reason and its one shortcut (%o)',
    (availability) => {
      render(panel({ availability }));
      expect(screen.getByText(EMPTY)).toBeInTheDocument();
      expect(screen.getByText(/This history is cleared when you close/)).toBeInTheDocument();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(screen.getByRole('button')).toHaveAccessibleName('✨ Suggest names');
    },
  );

  it('says why it is unavailable in a live region that was there before', () => {
    const { rerender } = render(panel());
    const region = screen.getByRole('status');
    rerender(panel({ availability: UNAVAILABLE }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('The organism designer is resting right now.');
    expect(region).toHaveTextContent(
      'You can still build one by hand. If it stays this way, save your organism, then reload the page.',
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

  it('the shortcut asks, and the focus stays in the tab it leaves', async () => {
    const onRequest = vi.fn();
    render(panel({ suggestNames: { block: null, onRequest } }));
    await userEvent.click(screen.getByRole('button', { name: '✨ Suggest names' }));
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
      'This organism has too many rules for the designer',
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

  it('says so when every returned name was already taken', () => {
    render(panel({ turns: [namesTurn([])] }));
    expect(
      screen.getByText('Those names are already in your library. Ask again for new ones.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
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
