'use client';

import { useEffect, useEffectEvent, useState, type ComponentType } from 'react';
import { styled } from '@mui/material/styles';
import type { AiTabPanelProps } from './AiTabPanel';

const LoadLine = styled('p')({
  margin: 0,
  fontSize: '13px',
  lineHeight: 1.6,
  color: 'var(--gol-text-secondary)',
});

export interface LazyAiTabPanelProps extends AiTabPanelProps {
  /** The ✨ AI tab has been opened: fetch its content (AR-35). */
  wanted: boolean;
  /** The content cannot be shown for the rest of this page's life. Called once. */
  onLoadFailed?(): void;
}

/**
 * `<AiTabPanel>` behind an `import()`, where a load that fails is a STATE.
 *
 * ⚠️ Not `next/dynamic`: its failed import throws during render, there is no error boundary in this
 * app, and Next's global error page would replace an Editor that may hold an unsaved draft. Offline
 * is exactly when that happens (Decision L.1).
 *
 * A failure is final for this page: the bundler's runtime keeps a chunk that failed
 * (`lib/designerFactory.ts`), so trying again would fail the same way.
 */
export default function LazyAiTabPanel({ wanted, onLoadFailed, ...panel }: LazyAiTabPanelProps) {
  const [Panel, setPanel] = useState<ComponentType<AiTabPanelProps> | null>(null);
  const [failed, setFailed] = useState(false);

  const fail = useEffectEvent(() => {
    setFailed(true);
    onLoadFailed?.();
  });

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    import('./AiTabPanel').then(
      // A component is a function, which a state setter would call.
      (loaded) => live && setPanel(() => loaded.default),
      () => live && fail(),
    );
    return () => {
      live = false;
    };
  }, [wanted]);

  if (Panel !== null) return <Panel {...panel} />;
  if (!wanted) return null;
  return (
    <LoadLine role="status">
      {failed
        ? '✨ AI could not be loaded. Your organism is safe; save it, then reload the page.'
        : 'Loading ✨ AI…'}
    </LoadLine>
  );
}
