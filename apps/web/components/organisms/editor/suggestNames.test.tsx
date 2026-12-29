import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MAX_CONDITIONS_PER_RULE,
  WIRE_FAILURE_OUTCOMES,
  type DesignerFailureOutcome,
  type DesignerResult,
  type NamesInput,
  type NamesOutput,
} from '@gol/designer';
import type { Organism } from '@gol/domain';
import {
  CONWAYS_CLASSIC,
  createFakeDesigner,
  createFakeRepositories,
  type FakeDesigner,
} from '@gol/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { failureMessage } from '@/lib/designer/designerCopy';
import { useDesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import OrganismEditorModal from './OrganismEditorModal';

/** ✨ Suggest names through the modal, on the real availability hook and a scripted port (Story 8.8). */

const FIRST = ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'];
const ok = (names: string[]): DesignerResult<NamesOutput> => ({ outcome: 'ok', result: { names } });

type EditorProps = Parameters<typeof OrganismEditorModal>[0];

function Page({ designer, ...props }: Omit<EditorProps, 'availability'>) {
  const availability = useDesignerAvailability(designer, { library: false, editor: true });
  return <OrganismEditorModal designer={designer} availability={availability} {...props} />;
}

function mount(
  designer: FakeDesigner,
  organism: Organism | null = null,
  library = [CONWAYS_CLASSIC],
) {
  const { organisms } = createFakeRepositories({ organisms: library });
  const save = vi.spyOn(organisms, 'save');
  const onClose = vi.fn();
  render(
    <Page
      designer={designer}
      open
      origin="library"
      organism={organism}
      onClose={onClose}
      onSaved={vi.fn()}
      library={library}
      battleSummaries={[]}
      organisms={organisms}
    />,
  );
  return { save, onClose };
}

const scripted = (...suggestNames: DesignerResult<NamesOutput>[]) =>
  createFakeDesigner({ suggestNames, statusFallback: { status: 'available' } });
const nameField = () => screen.getByRole('textbox', { name: 'Organism Name' });
const nameTrigger = () => screen.getByRole('button', { name: 'Suggest names' });
const log = () => screen.findByRole('log', { name: 'AI results' });

describe('✨ Suggest names in the Editor', () => {
  it('a pick changes the unsaved name only: dirty, valid, and not saved (AC1, AC2)', async () => {
    const user = userEvent.setup();
    const { save, onClose } = mount(scripted(ok(FIRST)));
    await user.click(nameTrigger());
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('✨ AI');
    const pick = await screen.findByRole('button', { name: 'Polyp' });
    expect(nameField()).toHaveValue('');

    await user.click(pick);
    expect(nameField()).toHaveValue('Polyp');
    expect(pick).toHaveAttribute('aria-pressed', 'true');
    expect(pick).toHaveFocus();
    expect(save).not.toHaveBeenCalled();
    // Dirty: closing asks first.
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('dialog', { name: /unsaved/i })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the empty tab’s shortcut is the same action', async () => {
    const user = userEvent.setup();
    const designer = scripted(ok(FIRST));
    mount(designer);
    await user.click(screen.getByRole('tab', { name: '✨ AI' }));
    await user.click(await screen.findByRole('button', { name: '✨ Suggest names' }));
    expect(await screen.findByRole('button', { name: 'Reef' })).toBeInTheDocument();
    expect(designer.calls.filter(({ method }) => method === 'suggestNames')).toHaveLength(1);
  });

  it('while the request runs the Name ✨ is off, with its reason (AC1)', async () => {
    const user = userEvent.setup();
    const designer = scripted();
    let answer: (result: DesignerResult<NamesOutput>) => void = () => {};
    vi.spyOn(designer, 'suggestNames').mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    mount(designer);
    await user.click(nameTrigger());
    // The shortcut is the empty state's, and a turn exists by now: the Name ✨ is the one left.
    expect(await within(await log()).findByText('Thinking of names…')).toBeInTheDocument();
    expect(nameTrigger()).toHaveAttribute('aria-disabled', 'true');
    expect(nameTrigger()).toHaveAccessibleDescription('✨ AI is working…');
    answer(ok(FIRST));
    await screen.findByRole('button', { name: 'Reef' });
    expect(nameTrigger()).not.toHaveAttribute('aria-disabled');
  });

  it('a rule with too many conditions turns it off with that reason (AC5)', () => {
    const [rule] = CONWAYS_CLASSIC.survivalRules;
    if (rule === undefined || rule.conditions[0] === undefined) throw new Error('fixture');
    const crowded: Organism = {
      ...CONWAYS_CLASSIC,
      id: 'crowded',
      survivalRules: [
        {
          ...rule,
          conditions: Array.from(
            { length: MAX_CONDITIONS_PER_RULE + 1 },
            () => rule.conditions[0]!,
          ),
        },
      ],
    };
    mount(scripted(), crowded, [crowded]);
    expect(nameTrigger()).toHaveAttribute('aria-disabled', 'true');
    expect(nameTrigger()).toHaveAccessibleDescription(
      "One of this organism's rules has too many conditions for the AI designer",
    );
  });

  // Through the real dialog (owner decision, 2026-12-29): Escape is the tooltip's only while the
  // control is disabled.
  it('Escape on the enabled Name ✨ closes the Editor at once', async () => {
    const user = userEvent.setup();
    const { onClose } = mount(scripted());
    // By keyboard, as the tooltip opens on a visible focus: the Name ✨ is the stop after Name.
    nameField().focus();
    await user.tab();
    expect(nameTrigger()).toHaveFocus();
    await screen.findByRole('tooltip');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape on a disabled Name ✨ closes its tooltip first, and the Editor after', async () => {
    const user = userEvent.setup();
    const designer = createFakeDesigner({ statusFallback: { status: 'unavailable' } });
    const { onClose } = mount(designer);
    await waitFor(() => expect(nameTrigger()).toHaveAttribute('aria-disabled', 'true'));
    // By keyboard, as the tooltip opens on a visible focus: the Name ✨ is the stop after Name.
    nameField().focus();
    await user.tab();
    expect(nameTrigger()).toHaveFocus();
    await screen.findByRole('tooltip');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('its own saved name is not a library duplicate; another organism’s is (AC4)', async () => {
    const user = userEvent.setup();
    const own: Organism = { ...CONWAYS_CLASSIC, id: 'own', name: 'Reef' };
    const other: Organism = { ...CONWAYS_CLASSIC, id: 'other', name: 'BLOOM' };
    const designer = scripted(ok(FIRST));
    mount(designer, own, [own, other]);
    await user.click(nameTrigger());
    await screen.findByRole('button', { name: 'Reef' });
    expect(screen.queryByRole('button', { name: 'Bloom' })).toBeNull();
    const request = designer.calls.find(({ method }) => method === 'suggestNames')
      ?.request as NamesInput;
    expect(request.libraryNames).toEqual(['BLOOM']);
    expect(request.organism.rules).toHaveLength(own.survivalRules.length);
  });

  // Every failure the port can return, whichever of them the endpoint sends for `names` (AC7).
  it.each(WIRE_FAILURE_OUTCOMES)(
    '%s: says so in a turn, leaves the name, and the Editor still saves',
    async (outcome: DesignerFailureOutcome) => {
      const user = userEvent.setup();
      const exhausted = outcome === 'budget_exhausted';
      const { save } = mount(scripted({ outcome, retryAfterSeconds: 60 }));
      await user.type(nameField(), 'By hand');
      await user.click(nameTrigger());
      expect(
        await within(await log()).findByText(failureMessage('names', outcome, 60)),
      ).toBeInTheDocument();
      expect(nameField()).toHaveValue('By hand');

      if (exhausted) {
        expect(nameTrigger()).toHaveAttribute('aria-disabled', 'true');
        expect(nameTrigger()).toHaveAccessibleDescription(
          '✨ AI has reached its limit for today and is resting until tomorrow.',
        );
        expect(
          screen
            .getAllByRole('status')
            .some((region) =>
              region.textContent.includes(
                "The ✨ features are off until it's back. You can still build and edit organisms by hand.",
              ),
            ),
        ).toBe(true);
      } else {
        expect(nameTrigger()).not.toHaveAttribute('aria-disabled');
      }

      await user.type(nameField(), '!');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      expect(save.mock.calls[0]?.[0].name).toBe('By hand!');
    },
  );
});
