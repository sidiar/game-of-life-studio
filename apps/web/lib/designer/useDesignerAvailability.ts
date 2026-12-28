'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// ⚠️ `import type` only: this file is in the first load of three routes, and a value import would
// bring the contract's schemas with it (AR-3).
import type { DesignerStatus, OrganismDesigner } from '@gol/designer';

/**
 * The shortest wait before a timer checks again: a `retryAfterSeconds` of 0 must not become a loop of
 * requests. Also the wait after an `unavailable`, which names no time of its own.
 */
export const MIN_RECHECK_MS = 30_000;
/**
 * ⚠️ `setTimeout` holds its delay in a signed 32-bit integer, about 24.8 days. The monthly cap's
 * retry can be 31, which overflows and fires at once, in a loop. A timer that fires early finds the
 * cap still reached and arms itself again.
 */
export const MAX_RECHECK_MS = 3_600_000;

export interface DesignerAvailability {
  /**
   * `null` until the first answer since a surface opened with none open before it: the ✨ features
   * stay enabled meanwhile (RFC-009 Decision 10). `not_configured` is final and is never cleared.
   */
  readonly status: DesignerStatus | null;
  /**
   * A request ended in `budget_exhausted`: the same as that answer from `status()`, at once and
   * without another check (RFC-009 Decision 10). No other failure is reported here: one failed
   * request disables nothing.
   */
  reportBudgetExhausted(retryAfterSeconds: number | undefined): void;
}

/** The two places that hold ✨ features, and whether each is open. */
export interface DesignerSurfaces {
  library: boolean;
  editor: boolean;
}

interface Checker {
  /** Checks when a surface that was closed is now open. */
  sync(surfaces: DesignerSurfaces): void;
  /** Takes an answer that a request brought, in place of the one a check in flight would. */
  take(answer: DesignerStatus): void;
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
  // One timed check per `unavailable`, not a poll of an endpoint that is down.
  let recheckSpent = false;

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
      settle(answer);
    });
  }

  /** Publishes an answer and arms the timer it calls for. */
  function settle(answer: DesignerStatus) {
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
    } else if (answer.status === 'unavailable' && !recheckSpent) {
      // The client's chunk can arrive after `status()` gave up on it (`lib/designerFactory.ts`),
      // and no event says so.
      recheckSpent = true;
      retryTimer = setTimeout(check, MIN_RECHECK_MS);
    }
  }

  /** A check that something other than a timer asked for: it allows one timed check again. */
  function trigger() {
    recheckSpent = false;
    check();
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') trigger();
  };

  let disposed = false;
  function dispose() {
    disposed = true;
    inFlight?.abort();
    clearTimeout(retryTimer);
    window.removeEventListener('online', trigger);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  window.addEventListener('online', trigger);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    sync(surfaces) {
      const opened = (surfaces.library && !open.library) || (surfaces.editor && !open.editor);
      open = surfaces;
      if (opened && !disposed) trigger();
    },
    take(answer) {
      if (disposed) return;
      // Asked before the request ended, so its answer is older than this one.
      inFlight?.abort();
      inFlight = null;
      // A check that was waiting behind that one would be "another check" (RFC-009 Decision 10), and
      // its answer could undo this one. The cap's own timer asks next.
      checkAgain = false;
      clearTimeout(retryTimer);
      settle(answer);
    },
    dispose,
  };
}

/**
 * Whether the ✨ features can be used now, asked in the background (RFC-009 Decision 10): when a
 * surface opens, when the connection or the browser tab returns, once a spend cap's retry time has
 * passed, and one time 30 s after an `unavailable`. Nothing waits on it, and nothing listens while
 * no surface is open. The last answer is kept during a new check, and dropped when the last surface
 * closes.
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

  // With no surface open nothing keeps the answer current, so a surface that opens later must not
  // show it. Cleared during render: an effect would leave a frame with the old reason. On opening as
  // well as on closing, because an answer can land between the closing render and the effect cleanup
  // that aborts its check.
  const [wasAnyOpen, setWasAnyOpen] = useState(anyOpen);
  if (anyOpen !== wasAnyOpen) {
    setWasAnyOpen(anyOpen);
    if (status?.status !== 'not_configured') setStatus(null);
  }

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

  const reportBudgetExhausted = useCallback((retryAfterSeconds: number | undefined) => {
    // The Worker always sends the time. Without it, 0 becomes the shortest wait, and that check
    // brings the real one.
    checkerRef.current?.take({
      status: 'budget_exhausted',
      retryAfterSeconds: retryAfterSeconds ?? 0,
    });
  }, []);

  return useMemo(() => ({ status, reportBudgetExhausted }), [status, reportBudgetExhausted]);
}
