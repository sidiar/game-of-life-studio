'use client';

import { useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';

// Per-component imports only (AR-35), and a static import from `<OrganismEditorModal>`, which is
// already inside the Editor's lazy chunk.

const TITLE_ID = 'replace-description-dialog-title';
const BODY_ID = 'replace-description-dialog-body';

// Every other dialog's width and buttons (`<RuleDeleteConfirmDialog>` records why each is here and
// not in the theme).
const PAPER_MAX_WIDTH = '440px';
const BUTTON_SX = { fontSize: '13px', padding: '12px 24px' } as const;

// A HELD Enter on the button that opened this dialog auto-repeats into it.
function ignoreRepeatEnter(event: ReactKeyboardEvent<HTMLButtonElement>) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}

export interface ReplaceDescriptionDialogProps {
  open: boolean;
  /** The new description. Held by the caller until `onExited`: it still shows during the fade. */
  text: string;
  /** Cancel, Escape and the backdrop. Writes nothing. */
  onCancel(): void;
  onConfirm(): void;
  /** The close transition has finished: the caller's cue to write and to restore the focus. */
  onExited?(): void;
}

/**
 * Asks before "Use as description" replaces a description the user has (Story 8.13, FR-9.5). Composed
 * like `<RuleDeleteConfirmDialog>`, with its enter guard: until the dialog has finished opening, the
 * second click of a double-click does nothing on Replace or on the backdrop. `data-entered` on the
 * paper is what tests wait for.
 */
export default function ReplaceDescriptionDialog({
  open,
  text,
  onCancel,
  onConfirm,
  onExited,
}: ReplaceDescriptionDialogProps) {
  const [entered, setEntered] = useState(false);
  // Adjusted while rendering, not in an effect, which would first commit a stale `entered`.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setEntered(false);
  }

  // Not inline: MUI's type for the slot has no `data-*` field, and only a fresh literal is checked
  // for excess properties.
  const paperSlotProps = {
    sx: { maxWidth: PAPER_MAX_WIDTH },
    'data-entered': entered ? '' : undefined,
  };

  return (
    <Dialog
      open={open}
      onClose={(event, reason) => {
        if (reason === 'escapeKeyDown' && 'repeat' in event && event.repeat === true) return;
        if (reason === 'backdropClick' && !entered) return;
        onCancel();
      }}
      onTransitionExited={onExited}
      // `<OrganismEditorModal>` restores the focus: WebKit never focuses a `<button>` on click.
      disableRestoreFocus
      slotProps={{
        paper: paperSlotProps,
        transition: { onEntered: () => setEntered(true) },
      }}
      aria-labelledby={TITLE_ID}
      aria-describedby={BODY_ID}
    >
      <DialogTitle id={TITLE_ID}>Replace description?</DialogTitle>
      <DialogContent id={BODY_ID}>
        <DialogContentText>The current description will be replaced with:</DialogContentText>
        <DialogContentText
          sx={{ marginTop: '10px', color: 'var(--gol-text-primary)', overflowWrap: 'anywhere' }}
        >
          {text}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        {/* First and focused: an immediate Enter must hit the action that loses nothing. */}
        <Button
          type="button"
          onClick={onCancel}
          onKeyDown={ignoreRepeatEnter}
          autoFocus
          color="inherit"
          variant="outlined"
          sx={BUTTON_SX}
        >
          Cancel
        </Button>
        <Button
          type="button"
          onClick={() => {
            if (!entered) return;
            onConfirm();
          }}
          onKeyDown={ignoreRepeatEnter}
          variant="contained"
          sx={BUTTON_SX}
        >
          Replace
        </Button>
      </DialogActions>
    </Dialog>
  );
}
