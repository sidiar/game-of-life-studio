'use client';

import { useId, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import { styled } from '@mui/material/styles';
import { MAX_PROMPT_LENGTH, type OrganismDesigner } from '@gol/designer';
import VisuallyHidden from '@/components/VisuallyHidden';
import { availabilityMessage } from '@/lib/designer/availabilityCopy';
import { sendablePrompt } from '@/lib/designer/describeRequest';
import {
  DESCRIBE_TOO_LARGE,
  failureMessage,
  triggerBlockReason,
} from '@/lib/designer/designerCopy';
import type { DesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import { useDescribeRequest, type DescribeFailure } from '@/lib/designer/useDescribeRequest';
import type { EditorSeed } from './editor/OrganismEditorModal';

// Per-component imports only (AR-35). Reached by `import()` alone (`useDescribeDialog`): it brings the
// Dialog stack and the designer contract with it.

const TITLE_ID = 'describe-organism-dialog-title';
const BODY_ID = 'describe-organism-dialog-body';

/** The mock's (`ai-features.html`), wider than the confirmations' 440px. */
const PAPER_MAX_WIDTH = '520px';
const BUTTON_SX = { fontSize: '13px', padding: '12px 24px' } as const;

const EXAMPLES = [
  { label: 'fast invader', prompt: 'a fast-spreading invader that fills the dish' },
  {
    label: 'dies of old age',
    prompt: 'cells live exactly five cycles and then die of old age',
  },
  { label: 'blinker', prompt: 'blinks on and off forever' },
] as const;

// `.prompt-area`. `--gol-border-control`, not the mock's decorative border (SC 1.4.11).
const PromptArea = styled('textarea')({
  display: 'block',
  width: '100%',
  minHeight: '96px',
  marginTop: '16px',
  resize: 'none',
  background: 'var(--gol-bg-hover)',
  border: '1px solid var(--gol-border-control)',
  color: 'var(--gol-text-primary)',
  padding: '12px',
  fontSize: '14px',
  fontFamily: 'inherit',
  lineHeight: 1.5,
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '-2px',
  },
});
const Counter = styled('div')({
  marginTop: '4px',
  fontSize: '11px',
  textAlign: 'right',
  color: 'var(--gol-text-secondary)',
});

// `.examples`, `.chip`. No `transition` on a control whose `aria-disabled` flips (the axe-mid-fade
// rule every Editor control records).
const Examples = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px',
  marginTop: '10px',
});
const Example = styled('button')({
  background: 'transparent',
  border: '1px solid var(--gol-border-control)',
  color: 'var(--gol-text-secondary)',
  padding: '5px 10px',
  fontSize: '11px',
  fontFamily: 'inherit',
  cursor: 'pointer',
  '&:hover:not([aria-disabled="true"])': {
    borderColor: 'var(--gol-ai)',
    color: 'var(--gol-ai)',
  },
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
  '&[aria-disabled="true"]': {
    opacity: 0.4,
    cursor: 'not-allowed',
  },
  '&[aria-disabled="true"]:focus-visible': {
    opacity: 0.6,
  },
});

const Progress = styled('p')({
  margin: '14px 0 0',
  fontSize: '12px',
  color: 'var(--gol-ai)',
});
// `<AiTabPanel>`'s `WarningBlock` pair, which `themeTokens.test.ts` gates.
const Failure = styled('p')({
  margin: '14px 0 0',
  padding: '10px 12px',
  borderLeft: '2px solid var(--gol-danger)',
  background: 'var(--gol-bg-secondary)',
  fontSize: '12px',
  lineHeight: 1.5,
  color: 'var(--gol-text-primary)',
});
const Reason = styled('p')({
  margin: '14px 0 0',
  fontSize: '12px',
  lineHeight: 1.5,
  color: 'var(--gol-text-secondary)',
});

// `.btn-ai-solid`.
const BuildButton = styled('button')({
  background: 'var(--gol-ai)',
  border: '1px solid var(--gol-ai)',
  color: 'var(--gol-bg-primary)',
  padding: '12px 24px',
  fontSize: '13px',
  fontWeight: 600,
  fontFamily: 'inherit',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  cursor: 'pointer',
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
  '&[aria-disabled="true"]': {
    opacity: 0.4,
    cursor: 'not-allowed',
  },
  '&[aria-disabled="true"]:focus-visible': {
    opacity: 0.6,
  },
});

/** What the Library opens the Editor on. */
export type DescribeHandoff = EditorSeed & {
  /** The draft carries the note that it may not behave as described (CAP-3). */
  mismatch: boolean;
};

export interface DescribeOrganismDialogProps {
  open: boolean;
  /** The injected port (Decision L.3). */
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  /** FR-2.3's next unused colour, over the library the Editor will open on. */
  fallbackColorToken: string;
  /** A draft is ready. The caller closes the dialog and opens the Editor after the exit. */
  onDrafted(handoff: DescribeHandoff): void;
  /** Cancel, Escape and the backdrop. A request that runs is stopped. */
  onCancel(): void;
  onExited?(): void;
}

const failureText = (failure: DescribeFailure) =>
  failure.kind === 'too_large'
    ? DESCRIBE_TOO_LARGE
    : failureMessage('describe', failure.outcome, failure.retryAfterSeconds);

/**
 * ✨ Describe's prompt (CAP-1). It stays open until there is a draft: a request that fails leaves the
 * user here with the prompt as typed (CAP-6). `data-entered` on the paper is what tests wait for.
 */
export default function DescribeOrganismDialog({
  open,
  designer,
  availability,
  fallbackColorToken,
  onDrafted,
  onCancel,
  onExited,
}: DescribeOrganismDialogProps) {
  const counterId = useId();
  const reasonId = useId();
  const [prompt, setPrompt] = useState('');
  const [entered, setEntered] = useState(false);
  const request = useDescribeRequest({
    designer,
    availability,
    fallbackColorToken,
    onDrafted: (sent, { organism, report }) =>
      onDrafted({
        draft: organism,
        session: { prompt: sent, report },
        mismatch: report.mismatches.length > 0,
      }),
  });

  const running = request.phase === 'running';
  const failed = request.phase === 'failed';
  const unavailable = availabilityMessage(availability.status, 'library')?.title ?? null;
  const reason = running ? triggerBlockReason({ kind: 'busy' }) : unavailable;
  const blocked = reason !== null || sendablePrompt(prompt) === '';

  function submit() {
    // `open`: the dialog can still be clicked while it fades out.
    if (!open || blocked) return;
    request.submit(prompt);
  }
  function cancel() {
    request.cancel();
    onCancel();
  }

  function handlePromptKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    // The Enter that picks an input method's suggestion is not one of ours. WebKit ends the
    // composition before that keydown, which then has only the key code 229 to tell it by.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    // A held Enter on the button that opened this dialog auto-repeats into it.
    if (!event.repeat) submit();
  }

  // Not inline: MUI's type for the slot has no `data-*` field, and only a fresh literal is checked
  // for excess properties.
  const paperSlotProps = {
    sx: { width: '100%', maxWidth: PAPER_MAX_WIDTH, borderColor: 'var(--gol-ai-border)' },
    'data-entered': entered ? '' : undefined,
  };

  return (
    <Dialog
      open={open}
      onClose={(event, closeReason) => {
        if (closeReason === 'escapeKeyDown' && 'repeat' in event && event.repeat === true) return;
        // Until it has opened, the backdrop click is the second half of a double click.
        if (closeReason === 'backdropClick' && (!entered || running)) return;
        cancel();
      }}
      onTransitionExited={onExited}
      // `useDescribeDialog` restores the focus: WebKit never focuses a `<button>` on click.
      disableRestoreFocus
      slotProps={{
        paper: paperSlotProps,
        transition: { onEntered: () => setEntered(true) },
      }}
      aria-labelledby={TITLE_ID}
      aria-describedby={BODY_ID}
    >
      <DialogTitle id={TITLE_ID}>✨ Describe an Organism</DialogTitle>
      <DialogContent>
        <DialogContentText id={BODY_ID}>
          Say how it lives, grows or dies. AI builds a draft you can preview, tweak and save.
          Nothing is saved until you click Save.
        </DialogContentText>
        <PromptArea
          aria-label="Describe your organism"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={handlePromptKeyDown}
          maxLength={MAX_PROMPT_LENGTH}
          // Not `disabled`, which would drop the focus.
          readOnly={running}
          aria-describedby={counterId}
          autoFocus
        />
        <Counter id={counterId}>
          {prompt.length} / {MAX_PROMPT_LENGTH}
        </Counter>
        <Examples role="group" aria-label="Examples">
          {EXAMPLES.map((example) => (
            <Example
              key={example.label}
              type="button"
              aria-disabled={running || undefined}
              aria-describedby={running ? reasonId : undefined}
              onClick={running ? undefined : () => setPrompt(example.prompt)}
            >
              {example.label}
            </Example>
          ))}
        </Examples>
        {/* Both regions stay mounted and only their content changes: a region that is inserted
            together with its message is not announced. */}
        <div role="status">{running && <Progress>✨ Building your organism…</Progress>}</div>
        <div role="alert">{failed && <Failure>{failureText(request.failure)}</Failure>}</div>
        {/* Seen only where nothing else on the page says it: the progress line and a failure do. */}
        {reason !== null &&
          (running || failed ? (
            <VisuallyHidden id={reasonId}>{reason}</VisuallyHidden>
          ) : (
            <Reason id={reasonId}>{reason}</Reason>
          ))}
      </DialogContent>
      <DialogActions>
        <Button type="button" onClick={cancel} color="inherit" variant="outlined" sx={BUTTON_SX}>
          Cancel
        </Button>
        <BuildButton
          type="button"
          aria-disabled={blocked || undefined}
          aria-describedby={reason === null ? undefined : reasonId}
          onClick={submit}
        >
          ✨ Build draft
        </BuildButton>
      </DialogActions>
    </Dialog>
  );
}
