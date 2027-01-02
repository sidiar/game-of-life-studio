import { configure, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MAX_PROMPT_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  WIRE_FAILURE_OUTCOMES,
  type DescribeInput,
  type DescribeResult,
  type DesignerResult,
  type DesignerStatus,
} from '@gol/designer';
import { createFakeDesigner, createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { DESCRIBE_TOO_LARGE, failureMessage } from '@/lib/designer/designerCopy';
import DescribeOrganismDialog from './DescribeOrganismDialog';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });

type Answer = DesignerResult<DescribeResult>;
type Describe = (input: DescribeInput, signal: AbortSignal) => Promise<Answer>;
const DRAFT: Answer = { outcome: 'ok', result: describeResultFrom(createSeedsOrganism()) };
const never: Describe = () => new Promise(() => {});

async function mount(answer: Describe = never, status: DesignerStatus | null = null) {
  const port = vi.fn(answer);
  const onDrafted = vi.fn();
  const onCancel = vi.fn();
  const dialog = (current: DesignerStatus | null) => (
    <DescribeOrganismDialog
      open
      designer={{ ...createFakeDesigner({}), describe: port as never }}
      availability={{ status: current, reportBudgetExhausted: vi.fn() }}
      fallbackColorToken="sky-blue"
      onDrafted={onDrafted}
      onCancel={onCancel}
    />
  );
  const view = render(dialog(status));
  await waitFor(() => expect(screen.getByRole('dialog')).toHaveAttribute('data-entered', ''));
  return {
    port,
    onDrafted,
    onCancel,
    setStatus: (next: DesignerStatus) => view.rerender(dialog(next)),
  };
}

const input = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Describe your organism' });
const build = () => screen.getByRole('button', { name: '✨ Build draft' });
const alert = () => screen.getByRole('alert');
const progress = () => screen.getByRole('status');

describe('DescribeOrganismDialog', () => {
  it('asks for a prompt of 1 to 280 characters, and counts them (AC1)', async () => {
    const user = userEvent.setup();
    const { port } = await mount();
    expect(screen.getByRole('dialog', { name: '✨ Describe an Organism' })).toBeInTheDocument();
    expect(input()).toHaveFocus();
    expect(input()).toHaveAttribute('maxlength', String(MAX_PROMPT_LENGTH));
    expect(screen.getByText('0 / 280')).toBeInTheDocument();
    for (const empty of ['', '   ']) {
      if (empty !== '') await user.type(input(), empty);
      expect(build()).toHaveAttribute('aria-disabled', 'true');
      await user.click(build());
    }
    await user.type(input(), '{Enter}');
    expect(port).not.toHaveBeenCalled();
    await user.type(input(), 'reef');
    expect(screen.getByText('7 / 280')).toBeInTheDocument();
    expect(build()).not.toHaveAttribute('aria-disabled');
    expect(
      (await axe(document.body, { rules: { region: { enabled: false } } })).violations,
    ).toEqual([]);
  });

  it('an example replaces the text', async () => {
    const user = userEvent.setup();
    await mount();
    await user.type(input(), 'mine');
    await user.click(screen.getByRole('button', { name: 'blinker' }));
    expect(input()).toHaveValue('blinks on and off forever');
  });

  it('Enter submits; Shift+Enter, a held Enter and an input method’s Enter do not', async () => {
    const user = userEvent.setup();
    const { port } = await mount();
    await user.type(input(), 'a{Shift>}{Enter}{/Shift}b');
    expect(input()).toHaveValue('a\nb');
    const held = createEvent.keyDown(input(), { key: 'Enter', repeat: true });
    fireEvent(input(), held);
    expect(held.defaultPrevented).toBe(true);
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
    // WebKit's: the composition has already ended, and the key code alone says so.
    fireEvent.keyDown(input(), { key: 'Enter', keyCode: 229 });
    expect(progress()).toBeEmptyDOMElement();
    await user.type(input(), '{Enter}');
    expect(progress()).toHaveTextContent('✨ Building your organism…');
    await waitFor(() => expect(port).toHaveBeenCalledTimes(1));
    expect(port.mock.calls[0]![0].prompt).toBe('a\nb');
  });

  it('while it runs the prompt is read-only, and only Cancel or Escape ends it', async () => {
    const user = userEvent.setup();
    const { port, onCancel } = await mount();
    await user.type(input(), 'a reef{Enter}');
    expect(input()).toHaveAttribute('readonly');
    expect(input()).toHaveFocus();
    for (const name of ['✨ Build draft', 'blinker']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('button', { name })).toHaveAccessibleDescription('✨ AI is working…');
      await user.click(screen.getByRole('button', { name }));
    }
    expect(input()).toHaveValue('a reef');
    await user.click(document.querySelector('.MuiDialog-container')!);
    expect(onCancel).not.toHaveBeenCalled();
    await waitFor(() => expect(port).toHaveBeenCalledTimes(1));
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(port.mock.calls[0]![1].aborted).toBe(true);
  });

  it('hands a draft over with the prompt and the report (AC2)', async () => {
    const user = userEvent.setup();
    const { onDrafted, onCancel } = await mount(async () => DRAFT);
    await user.type(input(), ' a reef {Enter}');
    await waitFor(() => expect(onDrafted).toHaveBeenCalledTimes(1));
    expect(onDrafted.mock.calls[0]![0]).toMatchObject({
      draft: { name: 'Seeds', description: 'a reef', colorToken: 'sky-blue' },
      session: { prompt: 'a reef', report: { name: 'Seeds', ruleCount: 1 } },
      mismatch: false,
    });
    expect(onCancel).not.toHaveBeenCalled();
  });

  // `failure-modes.md`, row by row (AC4, CAP-6).
  it.each([
    ...WIRE_FAILURE_OUTCOMES.map((outcome) => [outcome, undefined] as const),
    ['budget_exhausted', 60] as const,
    ['budget_exhausted', 90_000] as const,
  ])('%s (%s s) keeps the prompt and says why', async (outcome, retryAfterSeconds) => {
    const user = userEvent.setup();
    const { onDrafted, onCancel } = await mount(async () => ({ outcome, retryAfterSeconds }));
    const region = alert();
    expect(region).toBeEmptyDOMElement();
    await user.type(input(), 'a reef{Enter}');
    await waitFor(() =>
      expect(region).toHaveTextContent(failureMessage('describe', outcome, retryAfterSeconds)),
    );
    // The same node as before its text, or nothing would announce it.
    expect(alert()).toBe(region);
    expect(progress()).toBeEmptyDOMElement();
    expect(input()).toHaveValue('a reef');
    expect(input()).not.toHaveAttribute('readonly');
    expect(onDrafted).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('a prompt over the body cap is not sent, and says why (AC7)', async () => {
    const { port } = await mount();
    // Past `maxlength`, which stops typing only: the cap is the request's own check.
    fireEvent.change(input(), { target: { value: 'x'.repeat(MAX_REQUEST_BODY_BYTES) } });
    fireEvent.click(build());
    await waitFor(() => expect(alert()).toHaveTextContent(DESCRIBE_TOO_LARGE));
    expect(port).not.toHaveBeenCalled();
  });

  it('a second try clears the message first', async () => {
    const user = userEvent.setup();
    await mount(async () => ({ outcome: 'off_topic' }));
    await user.type(input(), 'homework{Enter}');
    await waitFor(() => expect(alert()).not.toBeEmptyDOMElement());
    fireEvent.click(build());
    expect(alert()).toBeEmptyDOMElement();
    await waitFor(() => expect(alert()).not.toBeEmptyDOMElement());
  });

  it('is off with the reason when the designer went away meanwhile', async () => {
    const user = userEvent.setup();
    const { port, setStatus } = await mount();
    await user.type(input(), 'a reef');
    setStatus({ status: 'unavailable' });
    expect(build()).toHaveAttribute('aria-disabled', 'true');
    expect(build()).toHaveAccessibleDescription('The AI designer is resting right now.');
    await user.type(input(), '{Enter}');
    expect(port).not.toHaveBeenCalled();
    expect(progress()).toBeEmptyDOMElement();
  });
});
