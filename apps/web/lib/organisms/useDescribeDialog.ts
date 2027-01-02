'use client';

import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
// ⚠️ `import type` only, here and in the Library: this hook is in `/organisms`' first load, and the
// dialog brings the MUI Dialog stack and the designer contract (AR-3).
import type {
  DescribeHandoff,
  DescribeOrganismDialogProps,
} from '@/components/organisms/DescribeOrganismDialog';
import { useInertBackground } from '@/lib/useInertBackground';

export interface DescribeDialogOptions {
  /** ✨ Describe cannot be used now: `request` does nothing. */
  blocked: boolean;
  /** A draft, once the dialog has left the page: the Editor must never mount under it (AC2). */
  onDraft(handoff: DescribeHandoff): void;
  /** The dialog has left the page with no draft, so nothing covers the Library. */
  onReleased(): void;
}

export interface DescribeDialog {
  request(): void;
  /** The window is up, its code still loading or its fade still running. Current at any time. */
  isWindowActive(): boolean;
  /** The dialog's code could not be fetched, which lasts until a reload. */
  failed: boolean;
  /** `null` until the code has loaded: nothing shows meanwhile. */
  Dialog: ComponentType<DescribeOrganismDialogProps> | null;
  mounted: boolean;
  dialogProps: Pick<DescribeOrganismDialogProps, 'open' | 'onDrafted' | 'onCancel' | 'onExited'>;
}

/**
 * The Library's side of ✨ Describe: the window in its three phases, its code loaded on the first
 * click, and the handoff to the Editor (RFC-009 Decision 10).
 *
 * ⚠️ The code is loaded by a plain `import()` whose failure is a STATE, as in `<LazyAiTabPanel>`, and
 * not by `next/dynamic`: that one throws during render, there is no error boundary, and offline is
 * exactly when the first click fails (Decision L.1).
 *
 * Call it from the component that renders the dialog (`useOrganismEditorModal` says why).
 */
export function useDescribeDialog({
  blocked,
  onDraft,
  onReleased,
}: DescribeDialogOptions): DescribeDialog {
  const [Dialog, setDialog] = useState<DescribeDialog['Dialog']>(null);
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  // The authority beside `mounted`: two clicks can land before a render.
  const windowRef = useRef(false);
  const handoffRef = useRef<DescribeHandoff | null>(null);
  const restoreFocusRef = useRef(false);

  // Above the effect that restores the focus: React runs a commit's cleanups before its setups, and
  // `focus()` into a subtree that is still inert does nothing.
  useInertBackground(mounted);

  useEffect(() => {
    if (mounted || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    // Not from a place the user has already gone to.
    const active = document.activeElement;
    const focusIsLoose =
      active === null || active === document.body || active.closest('[role="dialog"]') !== null;
    if (focusIsLoose) document.querySelector<HTMLElement>('[data-describe-organism]')?.focus();
  }, [mounted]);

  function request() {
    if (blocked || failed || windowRef.current) return;
    windowRef.current = true;
    setMounted(true);
    if (Dialog !== null) {
      setOpen(true);
      return;
    }
    import('@/components/organisms/DescribeOrganismDialog').then(
      (loaded) => {
        // A component is a function, which a state setter would call.
        setDialog(() => loaded.default);
        setOpen(true);
      },
      () => {
        setFailed(true);
        release();
        onReleased();
      },
    );
  }

  /** The window is gone, and the focus goes back to the trigger. */
  function release() {
    windowRef.current = false;
    restoreFocusRef.current = true;
    setMounted(false);
  }

  const onDrafted = useCallback((handoff: DescribeHandoff) => {
    handoffRef.current = handoff;
    setOpen(false);
  }, []);
  // A Cancel during the fade after a draft arrived still wins: the last action is the one honoured
  // (the rule `useOrganismEditorModal`'s gate has).
  const onCancel = useCallback(() => {
    handoffRef.current = null;
    setOpen(false);
  }, []);

  function onExited() {
    const handoff = handoffRef.current;
    handoffRef.current = null;
    release();
    if (handoff === null) {
      onReleased();
      return;
    }
    // In this handler, so that the Editor mounts in the commit that unmounts the dialog. The Editor
    // takes the focus, and its own hook brings it back to the trigger.
    restoreFocusRef.current = false;
    onDraft(handoff);
  }

  const isWindowActive = useCallback(() => windowRef.current, []);

  return {
    request,
    isWindowActive,
    failed,
    Dialog,
    mounted,
    dialogProps: { open, onDrafted, onCancel, onExited },
  };
}
