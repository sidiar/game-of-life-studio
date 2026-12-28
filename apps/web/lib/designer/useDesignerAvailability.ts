'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
// ⚠️ `import type` only: this file is in the first load of three routes, and a value import would
// bring the contract's schemas with it (AR-3).
import type { DesignerStatus, OrganismDesigner } from '@gol/designer';

/** A `retryAfterSeconds` of 0 must not become a loop of requests. */
export const MIN_RECHECK_MS = 30_000;
/**
 * ⚠️ `setTimeout` holds its delay in a signed 32-bit integer, about 24.8 days. The monthly cap's
 * retry can be 31, which overflows and fires at once, in a loop. A timer that fires early finds the
 * cap still reached and arms itself again.
 */
export const MAX_RECHECK_MS = 3_600_000;

export interface DesignerAvailability {
  /** `null` until the first answer: the ✨ features stay enabled meanwhile (RFC-009 Decision 10). */
  readonly status: DesignerStatus | null;
}

/** The two places that hold ✨ features, and whether each is open. */
export interface DesignerSurfaces {
  library: boolean;
  editor: boolean;
}

interface Checker {
  /** Checks when a surface that was closed is now open. */
  sync(surfaces: DesignerSurfaces): void;
  dispose(): void;
}

function createChecker(
  designer: OrganismDesigner,
  onAnswer: (status: DesignerStatus) => void,
): Checker {
  let open: DesignerSurfaces = { library: false, editor: false };
  let inFlight: AbortController | null = null;
  let checkAgain = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  // One check at a time. A laptop waking fires `online` and `visibilitychange` together, and the
  // endpoint's throttle answers a burst with `unavailable`.
  function check() {
    if (inFlight !== null) {
      checkAgain = true;
      return;
    }
    clearTimeout(retryTimer);
    const controller = new AbortController();
    inFlight = controller;
    // No `catch`: every port method resolves (RFC-009 Decision 2), and one that rejects is a bug to
    // see, not an availability.
    void designer.status(controller.signal).then((answer) => {
      if (controller.signal.aborted) return;
      inFlight = null;
      onAnswer(answer);
      // Final: whether a build has an endpoint is decided when it is built.
      if (answer.status === 'not_configured') {
        dispose();
        return;
      }
      if (checkAgain) {
        checkAgain = false;
        check();
      } else if (answer.status === 'budget_exhausted') {
        const delay = answer.retryAfterSeconds * 1000;
        retryTimer = setTimeout(check, Math.min(MAX_RECHECK_MS, Math.max(MIN_RECHECK_MS, delay)));
      }
    });
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') check();
  };

  let disposed = false;
  function dispose() {
    disposed = true;
    inFlight?.abort();
    clearTimeout(retryTimer);
    window.removeEventListener('online', check);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    sync(surfaces) {
      const opened = (surfaces.library && !open.library) || (surfaces.editor && !open.editor);
      open = surfaces;
      if (opened && !disposed) check();
    },
    dispose,
  };
}

/**
 * Whether the ✨ features can be used now, asked in the background (RFC-009 Decision 10): when a
 * surface opens, when the connection or the browser tab returns, and once a spend cap's retry time
 * has passed. Nothing waits on it, and nothing listens while no surface is open.
 *
 * Called once per page, by the component that renders the Editor, so that every ✨ feature on the
 * page reads one answer.
 */
export function useDesignerAvailability(
  designer: OrganismDesigner,
  { library, editor }: DesignerSurfaces,
): DesignerAvailability {
  const [status, setStatus] = useState<DesignerStatus | null>(null);
  const checkerRef = useRef<Checker | null>(null);
  // The port that answered `not_configured`: opening the Editor again must not ask it again.
  const notConfiguredRef = useRef<OrganismDesigner | null>(null);
  const anyOpen = library || editor;

  useEffect(() => {
    if (!anyOpen || notConfiguredRef.current === designer) return;
    const checker = createChecker(designer, (answer) => {
      if (answer.status === 'not_configured') notConfiguredRef.current = designer;
      setStatus(answer);
    });
    checkerRef.current = checker;
    return () => {
      checkerRef.current = null;
      checker.dispose();
    };
  }, [designer, anyOpen]);

  // After the effect above, which makes the checker. `designer` is listed because a new port gets a
  // new checker, which has seen no surface open yet.
  useEffect(() => {
    checkerRef.current?.sync({ library, editor });
  }, [designer, library, editor]);

  return useMemo(() => ({ status }), [status]);
}
