import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { AiTurn } from '@/lib/designer/aiSession';
import type { DesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import AiTabPanel, { type AiTabPanelProps } from './AiTabPanel';

const AVAILABLE: DesignerAvailability = { status: { status: 'available' } };
const UNAVAILABLE: DesignerAvailability = { status: { status: 'unavailable' } };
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

/** Inside a tab panel, which is what scrolls. */
const panel = (props: Partial<AiTabPanelProps> = {}) => (
  <div role="tabpanel" aria-label="✨ AI">
    <AiTabPanel availability={AVAILABLE} turns={[]} active {...props} />
  </div>
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AiTabPanel', () => {
  it.each([[AVAILABLE], [{ status: null }]])(
    'with no turns says what the tab does, with no reason and no button (%o)',
    (availability) => {
      render(panel({ availability }));
      expect(screen.getByText(EMPTY)).toBeInTheDocument();
      expect(screen.getByText(/This history is cleared when you close/)).toBeInTheDocument();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      expect(screen.queryByRole('button')).toBeNull();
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

  it.each([
    ['empty', {}],
    ['unavailable', { availability: UNAVAILABLE }],
    ['with turns', { turns: TURNS }],
  ])('has no axe violations: %s', async (_label, props) => {
    const { container } = render(panel(props));
    expect((await axe(container)).violations).toEqual([]);
  });
});
