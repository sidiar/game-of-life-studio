import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import OrganismEditorLayout, {
  EDITOR_BREAKPOINTS,
  type OrganismEditorLayoutProps,
} from './OrganismEditorLayout';

/**
 * Story 4.4's layout contract — STRUCTURE only, never layout. jsdom has no layout engine: every
 * `getBoundingClientRect` is zeros, `scrollHeight` is 0 and a `getComputedStyle(...).width` read
 * is `''`, so a width or scroll assertion here is `'' === ''` (Story 4.2's review class) and proves
 * nothing. The tiers, the widths and the independent scroll are `e2e/organisms.spec.ts`'s.
 */
describe('OrganismEditorLayout', () => {
  const REGION_NAMES = ['Basic Information', 'Survival Rules', 'Preview and AI'];

  /** The layout as a session starts: Preview & Test showing, nothing new. */
  const layout = (props: Partial<OrganismEditorLayoutProps> = {}) => (
    <OrganismEditorLayout sideTab="preview" onSideTabChange={vi.fn()} aiHasNew={false} {...props} />
  );

  it('renders three region landmarks in DOM order', () => {
    render(layout());

    // One ordered read, not three separate `getByRole`s — those pass in any order, and DOM order
    // is the visual order at every tier (SC 1.3.2 / 2.4.3), so the order IS the contract.
    const regions = screen.getAllByRole('region');
    expect(regions).toHaveLength(REGION_NAMES.length);
    regions.forEach((region, index) => expect(region).toHaveAccessibleName(REGION_NAMES[index]));
  });

  it('names the two headed columns by exactly one level-3 heading each, and the third has none', () => {
    render(layout());

    const [basic, rules, side] = screen.getAllByRole('region');
    if (!basic || !rules || !side) throw new Error('expected three regions');
    for (const region of [basic, rules]) {
      const headings = within(region).getAllByRole('heading');
      expect(headings).toHaveLength(1);
      const heading = within(region).getByRole('heading', { level: 3 });
      // The heading IS the `aria-labelledby` target, not merely text that matches it — a
      // cross-wired id (Basic Information's section naming itself by Rules' `<h3>`) fails here.
      expect(heading.id).toBe(region.getAttribute('aria-labelledby'));
    }
    expect(within(side).queryByRole('heading')).toBeNull();
  });

  it('renders each slot inside its own region and nowhere else', () => {
    render(
      layout({
        basicInfo: <div data-testid="probe-basic" />,
        rules: <div data-testid="probe-rules" />,
        preview: <div data-testid="probe-preview" />,
      }),
    );

    const [basic, rules, preview] = screen.getAllByRole('region');
    if (!basic || !rules || !preview) throw new Error('expected three regions');

    expect(within(basic).getByTestId('probe-basic')).toBeInTheDocument();
    expect(within(basic).queryByTestId('probe-rules')).toBeNull();
    expect(within(basic).queryByTestId('probe-preview')).toBeNull();

    expect(within(rules).getByTestId('probe-rules')).toBeInTheDocument();
    expect(within(rules).queryByTestId('probe-basic')).toBeNull();
    expect(within(rules).queryByTestId('probe-preview')).toBeNull();

    expect(within(preview).getByTestId('probe-preview')).toBeInTheDocument();
    expect(within(preview).queryByTestId('probe-basic')).toBeNull();
    expect(within(preview).queryByTestId('probe-rules')).toBeNull();
  });

  // No placeholder, no "coming soon" (NFR-4.1): an omitted slot leaves the column at its header
  // row (heading pair, no action) and nothing else, so 4.5–4.15 each add content rather than
  // replace a stand-in. Story 4.10 wraps the heading pair in a header row — this guard moves one
  // level down rather than being forked per column.
  it('renders only the header row in a column whose slot is omitted', () => {
    render(layout());

    const headed = screen.getAllByRole('region').slice(0, 2);
    expect(headed).toHaveLength(2);
    for (const region of headed) {
      // `childNodes`, not `children`: a bare-string slot renders a text node, which `children`
      // (elements only) would not count — and a text-only "coming soon" is exactly the stand-in
      // this test exists to refuse.
      expect(region.childNodes).toHaveLength(1);
      const header = region.childNodes[0];
      expect(header?.nodeName).toBe('DIV');
      const info = (header as HTMLElement).childNodes;
      expect(info).toHaveLength(1);
      expect(info[0]?.nodeName).toBe('DIV');
      const headingPair = (info[0] as HTMLElement).childNodes;
      expect(headingPair).toHaveLength(2);
      expect(headingPair[0]?.nodeName).toBe('H3');
      expect(headingPair[1]?.nodeName).toBe('P');
    }
  });

  // Story 4.10: the Rules header's action slot, rendered beside the heading pair — outside the
  // `rules` slot, so the list and the empty state below never own the header.
  it('renders rulesAction inside the Survival Rules header and nowhere else', () => {
    render(layout({ rulesAction: <button data-testid="probe-action" /> }));

    const [basic, rules, preview] = screen.getAllByRole('region');
    if (!basic || !rules || !preview) throw new Error('expected three regions');

    const probe = within(rules).getByTestId('probe-action');
    expect(probe).toBeInTheDocument();
    const header = rules.childNodes[0] as HTMLElement;
    expect(header.nodeName).toBe('DIV');
    expect(probe.parentElement).toBe(header);
    // A sibling AFTER the info div, not before it.
    expect(header.childNodes[0]?.nodeName).toBe('DIV');
    expect(header.childNodes[1]).toBe(probe);

    expect(within(basic).queryByTestId('probe-action')).toBeNull();
    expect(within(preview).queryByTestId('probe-action')).toBeNull();
  });

  it('renders exactly one child in the Rules header when rulesAction is omitted', () => {
    render(layout());

    const rules = screen.getAllByRole('region')[1];
    if (!rules) throw new Error('expected the Rules region');
    const header = rules.childNodes[0] as HTMLElement;
    expect(header.childNodes).toHaveLength(1);
  });

  describe('the side tabs (Story 8.7)', () => {
    const probes = {
      preview: <button type="button">Play</button>,
      ai: <button type="button">Suggest</button>,
    };
    const panels = () => screen.getAllByRole('tabpanel', { hidden: true });

    it('shows Preview & Test, and keeps the ✨ AI panel mounted, hidden and out of reach', () => {
      render(layout(probes));

      expect(screen.getAllByRole('tab').map((tab) => tab.getAttribute('aria-selected'))).toEqual([
        'true',
        'false',
      ]);
      expect(panels()).toHaveLength(2);
      expect(panels()[0]).not.toHaveAttribute('hidden');
      expect(panels()[1]).toHaveAttribute('hidden');
      // ⚠️ True of any element with the attribute, whatever its style: that a styled `display` does
      // not undo the hiding is proven in a browser (`e2e/aiTab.spec.ts`, `toBeHidden()`).
      expect(panels()[1]).not.toBeVisible();
      expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Preview & Test');
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Suggest' })).toBeNull();
      expect(screen.getByText('Suggest')).toBeInTheDocument();
    });

    it('shows ✨ AI, and keeps the preview the same DOM node', () => {
      const { rerender } = render(layout(probes));
      const play = screen.getByRole('button', { name: 'Play' });
      rerender(layout({ ...probes, sideTab: 'ai' }));

      expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('✨ AI');
      expect(screen.getByRole('tabpanel')).toHaveAccessibleName('✨ AI');
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
      expect(screen.getByText('Play')).toBe(play);
      expect(panels()[0]).not.toBeVisible();
    });

    it('ties each tab to its panel', () => {
      render(layout());
      const tabs = screen.getAllByRole('tab');
      expect(tabs.map((tab) => tab.getAttribute('aria-controls'))).toEqual(
        panels().map((panel) => panel.id),
      );
      expect(panels().map((panel) => panel.getAttribute('aria-labelledby'))).toEqual(
        tabs.map((tab) => tab.id),
      );
    });

    it('asks for the tab that is clicked; an arrow key only moves the focus, Enter selects', async () => {
      const user = userEvent.setup();
      const onSideTabChange = vi.fn();
      render(layout({ onSideTabChange }));
      const [preview, ai] = screen.getAllByRole('tab');

      await user.click(ai as HTMLElement);
      expect(onSideTabChange.mock.calls).toEqual([['ai']]);

      onSideTabChange.mockClear();
      await user.click(preview as HTMLElement);
      expect(onSideTabChange).not.toHaveBeenCalled();
      await user.keyboard('{ArrowRight}');
      expect(ai).toHaveFocus();
      expect(onSideTabChange).not.toHaveBeenCalled();
      await user.keyboard('{Enter}');
      expect(onSideTabChange.mock.calls).toEqual([['ai']]);
    });

    it('puts a labelled dot on ✨ AI while something is new', () => {
      const { container, rerender } = render(layout());
      const ai = () => screen.getAllByRole('tab')[1];
      expect(ai()).toHaveAccessibleName('✨ AI');
      expect(container.querySelector('[data-ai-new]')).toBeNull();
      rerender(layout({ aiHasNew: true }));
      expect(ai()).toHaveAccessibleName('✨ AI, new result');
      expect(container.querySelector('[data-ai-new]')).toHaveAttribute('aria-hidden', 'true');
    });
  });

  // Story 8.8: the log a result lands in is inside the hidden panel, and a tab's name is not announced.
  it('announces a new result outside both panels, in a region that was there before', () => {
    const { rerender } = render(layout());
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    expect(region.closest('[role="tabpanel"]')).toBeNull();
    rerender(layout({ aiHasNew: true }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('New result in the ✨ AI tab.');
    // Opening the tab is what clears `aiHasNew` (`aiSession.ts`); the layout reads the prop alone.
    rerender(layout({ sideTab: 'ai', aiHasNew: false }));
    expect(region).toBeEmptyDOMElement();
  });

  // The e2e viewports (1440 full, 1280/1194 compressed, 1000 fold) are chosen around these two
  // numbers; pinning them here means a drift fails a unit test, not a WebKit run.
  it('exports the UX-DR5 breakpoints', () => {
    expect(EDITOR_BREAKPOINTS).toEqual({ compress: 1400, fold: 1024 });
  });

  it.each([
    ['preview', false],
    ['preview', true],
    ['ai', false],
  ] as const)('has no axe violations (%s showing, new: %s)', async (sideTab, aiHasNew) => {
    const { container } = render(layout({ sideTab, aiHasNew }));

    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });
});
