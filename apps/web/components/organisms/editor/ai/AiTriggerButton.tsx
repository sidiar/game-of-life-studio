'use client';

import { useId, useState } from 'react';
import Tooltip from '@mui/material/Tooltip';
import { styled } from '@mui/material/styles';
import VisuallyHidden from '@/components/VisuallyHidden';
import { triggerBlockReason } from '@/lib/designer/designerCopy';
import type { AiTriggerBlock } from '@/lib/designer/useNameSuggestions';

// Positioned, so that the hidden reason is laid out here and not against the dialog.
const Wrap = styled('span')({
  position: 'relative',
  display: 'flex',
  flexShrink: 0,
});

// Mock: `.icon-ai` and `.btn-ai` (`ai-features.html:68-73, 117-118`). No `transition` (the
// axe-mid-fade rule every Editor control records).
const Trigger = styled('button')({
  width: '100%',
  background: 'var(--gol-ai-soft)',
  border: '1px solid var(--gol-ai-border)',
  color: 'var(--gol-ai)',
  padding: '10px 16px',
  fontSize: '12px',
  fontWeight: 600,
  fontFamily: 'inherit',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  cursor: 'pointer',
  '&[data-variant="icon"]': {
    width: '44px',
    padding: 0,
    fontSize: '16px',
  },
  '&:hover:not([aria-disabled="true"])': {
    background: 'var(--gol-ai-hover)',
  },
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
  '&[aria-disabled="true"]': {
    opacity: 0.4,
    cursor: 'not-allowed',
  },
  // The fade takes the focus ring with it, and a disabled ✨ still gets the focus: at 0.4 the ring is
  // under the 3:1 a focus indicator needs.
  '&[aria-disabled="true"]:focus-visible': {
    opacity: 0.6,
  },
});

export interface AiTriggerButtonProps {
  /** What the action is called, without the ✨. */
  label: string;
  /** `icon` shows the ✨ alone and names it in the tooltip; `labelled` shows both. */
  variant: 'icon' | 'labelled';
  /** Why the action cannot be used now, or `null`. */
  block: AiTriggerBlock | null;
  onTrigger(): void;
  /** Marks the button itself, for a caller that gives the focus back to it. */
  'data-try-again'?: '';
  'data-refine'?: '';
}

/**
 * A ✨ trigger that stays visible while disabled, with the reason as a tooltip (`entry-points.md`).
 *
 * ⚠️ `aria-disabled`, never `disabled`: a natively disabled button is out of the tab order, so its
 * tooltip would reach neither a keyboard nor a touch user (Story 4.22). It also keeps the focus
 * where it is when a click starts a request.
 */
export default function AiTriggerButton({
  label,
  variant,
  block,
  onTrigger,
  'data-try-again': tryAgain,
  'data-refine': refine,
}: AiTriggerButtonProps) {
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const blocked = block !== null;
  // Empty when what is beside the button is the reason.
  const reason = blocked ? triggerBlockReason(block) : null;
  const title = reason ?? (variant === 'icon' ? `✨ ${label}` : '');

  return (
    <Wrap>
      <Tooltip
        title={title}
        enterDelay={0}
        // A tap on a disabled ✨ shows why. MUI's default waits for a long press, and a tap moves no
        // keyboard focus, so the reason would not reach a touch user.
        enterTouchDelay={blocked ? 0 : undefined}
        open={open && title !== ''}
        onOpen={() => setOpen(true)}
        onClose={() => setOpen(false)}
        // Inside the dialog, not in a portal beside it: what is outside an `aria-modal` dialog may be
        // unreachable for a screen reader, and is in no landmark. `fixed`, because the columns clip.
        slotProps={{ popper: { disablePortal: true, popperOptions: { strategy: 'fixed' } } }}
      >
        <Trigger
          type="button"
          data-variant={variant}
          data-try-again={tryAgain}
          data-refine={refine}
          // Always given: without one of its own, MUI's Tooltip makes its title the button's name.
          aria-label={variant === 'icon' ? label : `✨ ${label}`}
          aria-disabled={blocked || undefined}
          aria-describedby={reason ? reasonId : undefined}
          onClick={blocked ? undefined : onTrigger}
          // While disabled, Escape closes the tooltip and only that: the reason is a sentence that can
          // cover what is beside it, and the Editor's dialog would take the same key as its own close
          // (SC 1.4.13). Enabled, the tooltip is only the button's name, and Escape is the dialog's
          // (owner decision, 2026-12-29). A tooltip opened by the pointer while the focus is elsewhere
          // is not covered: that Escape reaches the dialog as well.
          onKeyDown={(event) => {
            // `title`: a tooltip with nothing to say is not showing, and must not take the key.
            if (event.key !== 'Escape' || !blocked || !open || title === '') return;
            event.stopPropagation();
            setOpen(false);
          }}
        >
          {variant === 'icon' ? <span aria-hidden="true">✨</span> : `✨ ${label}`}
        </Trigger>
      </Tooltip>
      {reason && <VisuallyHidden id={reasonId}>{reason}</VisuallyHidden>}
    </Wrap>
  );
}
