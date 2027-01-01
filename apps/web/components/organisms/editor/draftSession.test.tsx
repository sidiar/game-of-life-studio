import { configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Organism } from '@gol/domain';
import {
  CONWAYS_CLASSIC,
  createFakeDesigner,
  createFakeRepositories,
  createMockOrganisms,
} from '@gol/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ruleContentHash } from '@/lib/organisms/ruleContentHash';
import { PALETTE, resolvePaletteColor } from '@/lib/palette/paletteRegistry';
import OrganismEditorModal from './OrganismEditorModal';

/** A create session opened on a generated draft (Story 8.16), rendered with the `seed` prop. */

// A draft session loads the ✨ panel's chunk at mount, which is slow under coverage.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });

const PROMPT = 'A reef that spreads slowly';
const MOCKS = createMockOrganisms();
const LIBRARY: readonly Organism[] = [CONWAYS_CLASSIC, ...MOCKS];
const UNUSED_TOKEN = PALETTE.find(({ id }) =>
  LIBRARY.every((entry) => entry.colorToken !== id),
)!.id;

/** The record `buildDescribedOrganism` would hand over: its own id, hashed rules. */
async function describedDraft(colorToken: string = UNUSED_TOKEN): Promise<Organism> {
  const source = MOCKS[0];
  return {
    ...source,
    id: 'described-draft',
    name: 'Slow Reef',
    description: PROMPT,
    colorToken,
    survivalRules: await Promise.all(
      source.survivalRules.map(async (rule) => ({
        ...rule,
        contentHash: await ruleContentHash(rule),
      })),
    ),
  };
}

function mount(draft: Organism | null | undefined) {
  const repositories = createFakeRepositories({ organisms: [...LIBRARY] });
  const { organisms } = repositories;
  const save = vi.spyOn(organisms, 'save');
  const remove = vi.spyOn(organisms, 'delete');
  const onClose = vi.fn();
  render(
    <OrganismEditorModal
      designer={createFakeDesigner({
        suggestNames: [
          { outcome: 'ok', result: { names: ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'] } },
        ],
      })}
      availability={{ status: null, reportBudgetExhausted: vi.fn() }}
      open
      origin="library"
      organism={null}
      seed={draft && { draft, session: { prompt: PROMPT } }}
      onClose={onClose}
      onSaved={vi.fn()}
      library={LIBRARY}
      battleSummaries={[]}
      organisms={organisms}
      onRequestDelete={vi.fn()}
    />,
  );
  return { save, remove, onClose };
}

const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Organism Name' });
const button = (name: string) => screen.getByRole('button', { name });
const tab = (name: string) => screen.getByRole('tab', { name });
const ruleCards = () => document.querySelectorAll('[data-rule-card]');
const turns = async () =>
  within(await screen.findByRole('log', { name: 'AI results' })).getAllByRole('listitem');
const confirmation = () => screen.findByRole('dialog', { name: /unsaved/i });
const confirmationGone = () =>
  waitFor(() => expect(screen.queryByRole('dialog', { name: /unsaved/i })).toBeNull());
const reuseStatus = () => document.querySelector('[data-color-reuse-status]')!;

describe('the Editor on a generated draft', () => {
  it('is prefilled from the draft (AC1)', async () => {
    const user = userEvent.setup();
    const draft = await describedDraft();
    mount(draft);
    expect(nameField()).toHaveValue(draft.name);
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue(PROMPT);
    expect(screen.getByRole('textbox', { name: 'Dominance value' })).toHaveValue(
      String(draft.dominance),
    );
    const aging = screen.getByRole('switch', { name: 'Aging Degradation' });
    expect(aging.getAttribute('aria-checked') ?? String((aging as HTMLInputElement).checked)).toBe(
      String(draft.agingEnabled),
    );
    await user.click(button('Change Color'));
    expect(screen.getByRole('radio', { checked: true })).toHaveAccessibleName(
      resolvePaletteColor(draft.colorToken).name,
    );
    const summaries = [...document.querySelectorAll<HTMLInputElement>('[data-rule-summary]')];
    expect(summaries.map(({ value }) => value)).toEqual(
      draft.survivalRules.map(({ payload }) => payload.summary),
    );
  });

  it('opens on the ✨ AI tab with the prompt as its one turn (AC1)', async () => {
    mount(await describedDraft());
    expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('✨ AI');
    expect(screen.queryByRole('tabpanel', { name: 'Preview & Test' })).toBeNull();
    const [turn, ...others] = await turns();
    expect(others).toEqual([]);
    expect(turn).toHaveTextContent('You · ✨ Describe');
    expect(turn).toHaveTextContent(PROMPT);
    expect(screen.queryByRole('button', { name: '✨ Suggest names' })).toBeNull();
  });

  it.each([
    ['Back', (user: ReturnType<typeof userEvent.setup>) => user.click(button('Back to Library'))],
    ['✕', (user: ReturnType<typeof userEvent.setup>) => user.click(button('Close'))],
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('untouched, %s asks first, and nothing is written (AC2, AC3)', async (_, leave) => {
    const user = userEvent.setup();
    const draft = await describedDraft();
    const { save, onClose } = mount(draft);
    await leave(user);
    await user.click(within(await confirmation()).getByRole('button', { name: 'Keep Editing' }));
    await confirmationGone();
    expect(onClose).not.toHaveBeenCalled();
    expect(nameField()).toHaveValue(draft.name);
    expect(ruleCards()).toHaveLength(draft.survivalRules.length);

    await leave(user);
    await user.click(within(await confirmation()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(save).not.toHaveBeenCalled();
  });

  it('Save creates the organism under a new id, and later saves upsert it (AC3)', async () => {
    const user = userEvent.setup();
    const draft = await describedDraft();
    const { save, remove, onClose } = mount(draft);
    await user.click(button('Save'));
    await waitFor(() => expect(button('Save')).toBeEnabled());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const saved = save.mock.calls[0][0];
    expect(saved.id).not.toBe(draft.id);
    expect(saved).toEqual({ ...draft, id: saved.id });

    await user.click(button('Save'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1][0].id).toBe(saved.id);
    await waitFor(() => expect(button('Close')).toBeEnabled());
    await user.click(button('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: /unsaved/i })).toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });

  it('the confirmation’s Save writes the same record and closes (AC2, AC3)', async () => {
    const user = userEvent.setup();
    const draft = await describedDraft();
    const { save, onClose } = mount(draft);
    await user.click(button('Close'));
    await user.click(within(await confirmation()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(1);
    const saved = save.mock.calls[0][0];
    expect(saved).toEqual({ ...draft, id: saved.id });
    expect(saved.id).not.toBe(draft.id);
  });

  it('is still unsaved after an edit is reverted by hand (AC2)', async () => {
    const user = userEvent.setup();
    const draft = await describedDraft();
    const { onClose } = mount(draft);
    await user.type(nameField(), '!');
    await user.type(nameField(), '{Backspace}');
    expect(nameField()).toHaveValue(draft.name);
    await user.click(button('Close'));
    expect(await confirmation()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offers no Delete Organism, before or after a Save (AC4)', async () => {
    const user = userEvent.setup();
    const { save } = mount(await describedDraft());
    expect(screen.queryByRole('button', { name: 'Delete Organism' })).toBeNull();
    await user.click(button('Save'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button('Save')).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Delete Organism' })).toBeNull();
  });

  it('is edited and previewed like a hand-built organism (AC4)', async () => {
    const user = userEvent.setup();
    const draft = await describedDraft();
    const count = draft.survivalRules.length;
    mount(draft);

    await user.clear(nameField());
    await user.type(nameField(), 'Renamed');
    expect(nameField()).toHaveValue('Renamed');

    await user.click(screen.getAllByRole('button', { name: '+ Add Rule' })[0]);
    expect(ruleCards()).toHaveLength(count + 1);
    await user.click(button(`Delete rule ${count + 1}`));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Rule?' });
    // The dialog's guard ignores a click until it has entered.
    await waitFor(() => expect(confirm.closest('[data-entered]')).not.toBeNull());
    await user.click(within(confirm).getByRole('button', { name: 'Delete Rule' }));
    await waitFor(() => expect(ruleCards()).toHaveLength(count));

    await user.click(button('Change Color'));
    const other = resolvePaletteColor(PALETTE.at(-1)!.id).name;
    await user.click(screen.getByRole('radio', { name: other }));
    expect(document.querySelector('[data-selected-name]')).toHaveTextContent(other);

    await user.click(button('Suggest names'));
    await screen.findByRole('button', { name: 'Polyp' });
    expect((await turns()).length).toBeGreaterThan(1);
    expect((await turns())[0]).toHaveTextContent(PROMPT);

    await user.click(tab('Preview & Test'));
    expect(screen.getByRole('tabpanel', { name: 'Preview & Test' })).toBeVisible();
    await user.click(tab('✨ AI'));
    expect((await turns())[0]).toHaveTextContent(PROMPT);
  });

  it('warns at once only for a colour another organism wears (FR-2.3)', async () => {
    mount(await describedDraft(CONWAYS_CLASSIC.colorToken));
    expect(reuseStatus()).toHaveTextContent(`${CONWAYS_CLASSIC.name} already uses this color.`);
  });

  it('does not warn for the next unused colour', async () => {
    mount(await describedDraft());
    expect(reuseStatus()).toBeEmptyDOMElement();
  });

  it.each([null, undefined])(
    'with `seed` %s it is the plain create session (AC5)',
    async (draft) => {
      const user = userEvent.setup();
      const { onClose } = mount(draft);
      expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName('Preview & Test');
      expect(screen.queryByRole('log', { name: 'AI results' })).toBeNull();
      expect(nameField()).toHaveValue('');
      await user.click(button('Close'));
      expect(onClose).toHaveBeenCalledTimes(1);
    },
  );
});
