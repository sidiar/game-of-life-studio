import { configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DescribeResult, DesignerResult, RefineInput } from '@gol/designer';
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
import OrganismEditorModal from './OrganismEditorModal';

/** "Change it" in a session opened on a generated draft, through the modal (Story 8.18). */

vi.setConfig({ testTimeout: 60_000 });
configure({ asyncUtilTimeout: 20_000 });
vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
beforeEach(() => vi.mocked(countAiEvent).mockClear());

const PROMPT = 'nothing ever survives';
const SLOWER = 'make it spread slower';
type Answer = DesignerResult<DescribeResult>;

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

/** The organism of the draft under another name, its one rule kept. */
const renamed = (name: string, from: Organism): Answer => {
  const result = describeResultFrom(from);
  return {
    outcome: 'ok',
    result: {
      ...result,
      name,
      rules: result.rules.map((each, at) => ({
        ...each,
        keepId: from.survivalRules[at]!.id,
        summary: 'Born beside two.',
      })),
    },
  };
};

async function mount(
  answer?: (input: RefineInput, signal: AbortSignal) => Promise<Answer>,
  { plain = false } = {},
) {
  const { organisms } = createFakeRepositories({ organisms: [CONWAYS_CLASSIC] });
  const save = vi.spyOn(organisms, 'save');
  const draft = await seedDraft();
  const port = vi.fn(answer ?? (async () => renamed('Sleepy', draft)));
  const onClose = vi.fn();
  const report = { name: 'Seeds', ruleCount: 1, claims: [], mismatches: [] };
  const describePort = vi.fn(async () => renamed('Rebuilt', draft));
  render(
    <OrganismEditorModal
      designer={{
        ...createFakeDesigner({}),
        refine: port as never,
        describe: describePort as never,
      }}
      availability={{ status: null, reportBudgetExhausted: vi.fn() }}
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
  return { save, port, describePort, draft };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const box = () => screen.findByRole('textbox', { name: 'What should change?' });
const change = () => screen.getByRole('button', { name: '✨ Change it' });
const log = () => screen.getByRole('log');
const changed = (name: string) =>
  waitFor(() => expect(log()).toHaveTextContent(`I changed “${name}”.`));
const events = () => vi.mocked(countAiEvent).mock.calls.map(([path]) => path);
const sent = (port: Awaited<ReturnType<typeof mount>>['port'], at = 0) => port.mock.calls[at]![0];
const send = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.type(await box(), text);
  await user.click(change());
};

describe('✨ Change it', () => {
  it('changes the draft as it stands, asking no question, and saves nothing (AC3, AC4)', async () => {
    const user = userEvent.setup();
    const { port, save, draft } = await mount();
    await box();
    await user.type(field('Organism Name'), ' by hand');
    await user.clear(field('Dominance value'));
    await user.type(field('Dominance value'), '73');
    await user.tab();
    await send(user, SLOWER);

    expect(screen.queryByRole('dialog', { name: 'Replace this draft?' })).toBeNull();
    expect(log()).toHaveTextContent(`You · ✨ Change it${SLOWER}`);
    await changed('Sleepy');
    expect(log()).toHaveTextContent('It now has 1 rule. Nothing is saved until you click Save.');
    expect(port).toHaveBeenCalledTimes(1);
    expect(sent(port)).toMatchObject({
      instruction: SLOWER,
      history: [PROMPT],
      draft: {
        name: 'Seeds by hand',
        dominance: 73,
        description: PROMPT,
        rules: [{ id: draft.survivalRules[0]!.id, summary: 'Born beside two.' }],
      },
    });
    expect(sent(port)).not.toHaveProperty('organismId');
    expect(field('Organism Name')).toHaveValue('Sleepy');
    expect(field('Description')).toHaveValue(PROMPT);
    expect(await box()).toHaveValue('');
    expect(change()).toHaveAttribute('aria-disabled', 'true');
    expect(events()).toEqual(['ai/use/refine']);
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(events()).toEqual(['ai/use/refine', 'ai/kept/describe']);
  });

  it('sends the follow-ups that changed the draft as the history, and the id once saved', async () => {
    const user = userEvent.setup();
    const { port, save } = await mount();
    await send(user, SLOWER);
    await changed('Sleepy');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
    await send(user, 'funnier');
    await waitFor(() => expect(port).toHaveBeenCalledTimes(2));
    expect(sent(port, 1)).toMatchObject({
      history: [PROMPT, SLOWER],
      organismId: save.mock.calls[0]![0].id,
    });
  });

  it('a failure keeps the draft and the box, and is not in the history (AC13)', async () => {
    const user = userEvent.setup();
    let outcome: Answer = { outcome: 'off_topic' };
    const { port } = await mount(async () => outcome);
    await send(user, 'sing');
    await waitFor(() =>
      expect(log()).toHaveTextContent('I can only change how this organism lives'),
    );
    expect(field('Organism Name')).toHaveValue('Seeds');
    expect(await box()).toHaveValue('sing');
    outcome = { outcome: 'unavailable' };
    await user.click(change());
    await waitFor(() => expect(port).toHaveBeenCalledTimes(2));
    expect(sent(port, 1)).toMatchObject({ history: [PROMPT] });
  });

  it('starts the history again after Try again', async () => {
    const user = userEvent.setup();
    const { port } = await mount();
    await send(user, SLOWER);
    await changed('Sleepy');
    await user.click(screen.getByRole('button', { name: 'Start over from your description' }));
    const prompt = within(document.body).getByRole('textbox', { name: 'Your description' });
    await user.clear(prompt);
    await user.type(prompt, 'a new one');
    await user.click(screen.getByRole('button', { name: '✨ Try again' }));
    await waitFor(() => expect(log()).toHaveTextContent('I built “Rebuilt”'));
    await send(user, 'funnier');
    await waitFor(() => expect(port).toHaveBeenCalledTimes(2));
    expect(sent(port, 1)).toMatchObject({ history: ['a new one'] });
  });

  it('runs once, and every other ✨ waits meanwhile; what is typed is replaced', async () => {
    const user = userEvent.setup();
    let answer: (result: Answer) => void = () => {};
    const { port, draft } = await mount(() => new Promise((resolve) => (answer = resolve)));
    await user.type(await box(), SLOWER);
    await user.dblClick(change());
    expect(log()).toHaveTextContent('Changing the draft…');
    for (const name of ['✨ Change it', 'Suggest names', '✨ Explain this organism']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription('✨ AI is working…');
    }
    await waitFor(() => expect(port).toHaveBeenCalledTimes(1));
    await user.type(field('Organism Name'), ' typed');
    answer(renamed('Sleepy', draft));
    await changed('Sleepy');
    expect(field('Organism Name')).toHaveValue('Sleepy');
  });

  it('is off while a rule is unfinished', async () => {
    const user = userEvent.setup();
    const { port } = await mount();
    await user.type(await box(), SLOWER);
    await user.click(screen.getByRole('button', { name: /Add Rule/ }));
    expect(change()).toHaveAttribute('aria-disabled', 'true');
    await user.click(change());
    expect(port).not.toHaveBeenCalled();
    expect(events()).toEqual([]);
  });

  it('a session that was not opened from a description has no box', async () => {
    const user = userEvent.setup();
    await mount(undefined, { plain: true });
    await user.click(screen.getByRole('tab', { name: '✨ AI' }));
    await screen.findByRole('log');
    expect(screen.queryByRole('textbox', { name: 'What should change?' })).toBeNull();
  });
});
