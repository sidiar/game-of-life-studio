import { configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DescribeResult, DesignerResult, DesignerStatus } from '@gol/designer';
import {
  createFakeDesigner,
  createFakeRepositories,
  createMockWorkspace,
  createSeedsOrganism,
  describeResultFrom,
} from '@gol/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { availabilityMessage } from '@/lib/designer/availabilityCopy';
import { defaultColorToken } from '@/lib/palette/defaultColorToken';
import OrganismLibrary from './OrganismLibrary';

/** ✨ Describe from the Library to the Editor, with the real dialog, run and fact runner (Story 8.17). */

vi.setConfig({ testTimeout: 60_000 });
configure({ asyncUtilTimeout: 20_000 });
vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
beforeEach(() => vi.mocked(countAiEvent).mockClear());

const SEEDS = createSeedsOrganism();
const drafted = (...claimed: number[]): DesignerResult<DescribeResult> => ({
  outcome: 'ok',
  result: describeResultFrom(
    SEEDS,
    claimed.map((value) => ({ fact: 'maxAge', value })),
  ),
});
const AVAILABLE: DesignerStatus = { status: 'available' };

async function mount(
  describe: DesignerResult<DescribeResult>[] = [],
  status: DesignerStatus | 'pending' = AVAILABLE,
) {
  const { organisms, battles, ...store } = createFakeRepositories(createMockWorkspace());
  const library = await organisms.list();
  const designer = createFakeDesigner({
    describe,
    ...(status !== 'pending' && { statusFallback: status }),
  });
  if (status === 'pending') vi.spyOn(designer, 'status').mockReturnValue(new Promise(() => {}));
  render(
    <OrganismLibrary
      designer={designer}
      organisms={organisms}
      battles={battles}
      seedStatus="ready"
      workspace={store}
    />,
  );
  await screen.findByRole('list', { name: 'Organisms' });
  return { designer, library, organisms };
}

const trigger = () => screen.getByRole('button', { name: '✨ Describe an Organism' });
const create = () => screen.getByRole('button', { name: '+ Create New Organism' });
const reason = () => document.querySelector('[data-describe-reason]')!;
const prompt = () => screen.findByRole('dialog', { name: '✨ Describe an Organism' });
const editor = () => screen.findByRole('dialog', { name: 'Organism Editor' });
const events = () => vi.mocked(countAiEvent).mock.calls.map(([path]) => path);
const describeCalls = ({ calls }: { calls: readonly { method: string }[] }) =>
  calls.filter(({ method }) => method === 'describe');

describe('✨ Describe an Organism in the Library', () => {
  it('stands between Create and the search, enabled before the first answer (AC1)', async () => {
    await mount([], 'pending');
    const search = screen.getByRole('textbox', { name: 'Search organisms' });
    const { DOCUMENT_POSITION_FOLLOWING: following } = Node;
    expect(create().compareDocumentPosition(trigger())).toBe(following);
    expect(trigger().compareDocumentPosition(search)).toBe(following);
    expect(trigger()).toHaveAttribute('data-describe-organism');
    expect(trigger()).not.toHaveAttribute('aria-disabled');
    expect(reason()).toHaveAttribute('role', 'status');
    expect(reason()).toBeEmptyDOMElement();
  });

  it.each<[DesignerStatus]>([
    [{ status: 'unavailable' }],
    [{ status: 'not_configured' }],
    [{ status: 'budget_exhausted', retryAfterSeconds: 60 }],
    [{ status: 'budget_exhausted', retryAfterSeconds: 90_000 }],
  ])('is off with the reason in the page for %o, and Create is not (AC6)', async (status) => {
    const user = userEvent.setup();
    await mount([], status);
    await waitFor(() => expect(trigger()).toHaveAttribute('aria-disabled', 'true'));
    const { title, body } = availabilityMessage(status, 'library')!;
    expect(reason()).toHaveTextContent(`${title} ${body}`);
    expect(trigger()).toHaveAccessibleDescription(`${title} ${body}`);
    await user.click(trigger());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      (await axe(document.body, { rules: { region: { enabled: false } } })).violations,
    ).toEqual([]);
    await user.click(create());
    expect(await editor()).toBeInTheDocument();
  });

  it('opens the Editor on the draft only once the dialog is gone (AC2)', async () => {
    const user = userEvent.setup();
    const { library, organisms } = await mount([drafted(0)]);
    const save = vi.spyOn(organisms, 'save');
    await user.click(trigger());
    await prompt();
    let together = false;
    const observer = new MutationObserver(() => {
      together ||=
        document.querySelector('[data-editor-back]') !== null &&
        document.querySelector('#describe-organism-dialog-title') !== null;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await user.keyboard('cells that never grow old{Enter}');
    const dialog = await editor();
    observer.disconnect();
    expect(together).toBe(false);

    const field = (name: string) => within(dialog).getByRole('textbox', { name });
    expect(field('Organism Name')).toHaveValue('Seeds');
    expect(field('Description')).toHaveValue('cells that never grow old');
    const log = await within(dialog).findByRole('log');
    expect(log).toHaveTextContent('You · ✨ Describecells that never grow old');
    expect(log).toHaveTextContent('maxAge: 0 ✓');
    expect(events()).toEqual(['ai/use/describe']);
    expect(save).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0].colorToken).toBe(
      defaultColorToken(library.map(({ colorToken }) => colorToken)),
    );
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeEnabled(),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trigger()).toHaveFocus();
    expect(events()).toEqual(['ai/use/describe', 'ai/kept/describe']);
  });

  it('a draft that differs from its description opens with the note, and is counted (CAP-3)', async () => {
    const user = userEvent.setup();
    const { designer } = await mount([drafted(5), drafted()]);
    await user.click(trigger());
    await prompt();
    await user.keyboard('cells that live five cycles{Enter}');
    const note = await within(await editor()).findByText(/^This one may not behave/);
    expect(note).toHaveTextContent('it has cells that reach age 0 at most.');
    expect(describeCalls(designer)).toHaveLength(2);
    expect(events()).toEqual(['ai/use/describe', 'ai/mismatch/describe']);
  });

  it('a failure stays in the Library, and Cancel gives the focus back (AC4)', async () => {
    const user = userEvent.setup();
    await mount([{ outcome: 'off_topic' }]);
    await user.click(trigger());
    const dialog = await prompt();
    await user.keyboard('my homework{Enter}');
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('I can only help design'),
    );
    expect(within(dialog).getByRole('textbox')).toHaveValue('my homework');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trigger()).toHaveFocus();
  });

  it('a spend cap the request met turns the trigger off at once', async () => {
    const user = userEvent.setup();
    await mount([{ outcome: 'budget_exhausted', retryAfterSeconds: 60 }]);
    await user.click(trigger());
    const dialog = await prompt();
    await user.keyboard('a reef{Enter}');
    await waitFor(() => expect(reason()).toHaveTextContent('resting until tomorrow.'));
    expect(within(dialog).getByRole('button', { name: '✨ Build draft' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('one window at a time, whichever was asked for first', async () => {
    const user = userEvent.setup();
    await mount();
    const card = within(screen.getByRole('article', { name: 'Patient Defender' }));
    // In one task, as only a program can: nothing is inert yet.
    trigger().click();
    create().click();
    card.getByRole('button', { name: /^Edit/ }).click();
    card.getByRole('button', { name: /^Clone/ }).click();
    await prompt();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(screen.queryByText('Patient Defender (Copy)')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // And a delete in the same way, in both orders.
    card.getByRole('button', { name: /^Delete/ }).click();
    trigger().click();
    const question = await screen.findByRole('dialog', { name: /delete/i });
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    await user.click(within(question).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    trigger().click();
    card.getByRole('button', { name: /^Delete/ }).click();
    await prompt();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Held from before: the page behind a modal has no roles to ask for.
    const held = trigger();
    await user.click(create());
    await editor();
    held.click();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });

  it('opens nothing over the in-use question', async () => {
    const user = userEvent.setup();
    const { designer } = await mount([drafted()]);
    const held = trigger();
    await user.click(screen.getByRole('button', { name: 'Edit Aggressive Colonizer' }));
    await screen.findByRole('dialog', { name: /^Used in \d+ Battles?$/ });
    held.click();
    // Long enough for the dialog's code, had it been asked for.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: '✨ Describe an Organism' })).toBeNull();
    expect(describeCalls(designer)).toHaveLength(0);
  });
});
