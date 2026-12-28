'use client';

import { useEffect, useRef } from 'react';
import { styled } from '@mui/material/styles';
import type { AiTurn, AiTurnContent } from '@/lib/designer/aiSession';
import { availabilityMessage, failureMessage } from '@/lib/designer/designerCopy';
import type { DesignerAvailability } from '@/lib/designer/useDesignerAvailability';

/**
 * The content of the Editor's ✨ AI tab (Story 8.7, RFC-009 Decision 10). Mock:
 * `clinical-lab-theme/ai-features.html:169-203, 327-331`.
 *
 * It holds no action: each action's shortcut button in the empty state comes with the story that
 * delivers it (8.8, 8.13).
 */
export interface AiTabPanelProps {
  availability: DesignerAvailability;
  /** Newest last. */
  turns: readonly AiTurn[];
  /** Whether the tab is showing: a panel that is `hidden` cannot be scrolled. */
  active: boolean;
}

const Root = styled('div')({
  minHeight: '100%',
  display: 'flex',
  flexDirection: 'column',
});

// `.unavail`. The space below it is its own, so that the empty region above the head line takes none.
const UnavailableBox = styled('div')({
  border: '1px solid var(--gol-border)',
  background: 'var(--gol-bg-hover)',
  padding: '12px 14px',
  marginBottom: '12px',
  fontSize: '12px',
  lineHeight: 1.6,
  color: 'var(--gol-text-secondary)',
});
const UnavailableTitle = styled('strong')({
  display: 'block',
  color: 'var(--gol-text-primary)',
});

// `.ai-head`.
const HeadLine = styled('p')({
  margin: '0 0 14px',
  fontSize: '11px',
  lineHeight: 1.5,
  color: 'var(--gol-text-tertiary)',
});

// `.empty-ai`.
const EmptyState = styled('div')({
  margin: 'auto 0',
  padding: '10px',
  textAlign: 'center',
  fontSize: '13px',
  lineHeight: 1.6,
  color: 'var(--gol-text-secondary)',
});
const EmptyGlyph = styled('div')({
  marginBottom: '10px',
  fontSize: '28px',
  color: 'var(--gol-ai)',
});

// `.turns`, `.turn-user`, `.turn-ai`, `.who`.
const TurnList = styled('ol')({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '14px',
});
const Turn = styled('li')({
  fontSize: '13px',
  lineHeight: 1.55,
  color: 'var(--gol-text-primary)',
  overflowWrap: 'anywhere',
  '&[data-turn="user"]': {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    background: 'var(--gol-bg-hover)',
    border: '1px solid var(--gol-border)',
    padding: '10px 12px',
  },
  '&[data-turn="ai"]': {
    background: 'var(--gol-ai-soft)',
    borderLeft: '2px solid var(--gol-ai)',
    padding: '12px 14px',
  },
});
const TurnLabel = styled('div')({
  marginBottom: '4px',
  fontSize: '10px',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  color: 'var(--gol-text-tertiary)',
  // `--gol-text-tertiary` is under AA on `--gol-ai-soft` (4.41:1).
  '[data-turn="ai"] > &': {
    color: 'var(--gol-ai)',
  },
});
const Progress = styled('span')({
  fontSize: '12px',
  color: 'var(--gol-ai)',
});

// No `default`: a content kind added to the union is a compile error here.
function turnBody(content: AiTurnContent): React.JSX.Element {
  switch (content.kind) {
    case 'text':
      return <>{content.text}</>;
    case 'progress':
      return <Progress>{content.text}</Progress>;
    case 'failure':
      return <>{failureMessage(content.outcome, content.retryAfterSeconds)}</>;
  }
}

export default function AiTabPanel({ availability, turns, active }: AiTabPanelProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const seenTurnsRef = useRef(0);
  const message = availabilityMessage(availability.status);

  // To the end when a turn is added. One that was added while the tab was hidden waits for the tab
  // to show: a `display: none` box has no scroll position to set, and it is the new result the user
  // opens the tab for. The panel around this component is the scroll container.
  useEffect(() => {
    if (!active || turns.length === seenTurnsRef.current) return;
    seenTurnsRef.current = turns.length;
    const panel = rootRef.current?.closest('[role="tabpanel"]');
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [active, turns.length]);

  return (
    <Root ref={rootRef}>
      {/* Both live regions stay mounted and only their content changes: a region that is inserted
          together with its message is not announced. */}
      <div role="status">
        {message !== null && (
          <UnavailableBox>
            <UnavailableTitle>{message.title}</UnavailableTitle>
            {message.body}
          </UnavailableBox>
        )}
      </div>
      <HeadLine>
        Results from ✨ actions on this organism. This history is cleared when you close the editor.
      </HeadLine>
      {turns.length === 0 && (
        <EmptyState>
          <EmptyGlyph aria-hidden="true">✨</EmptyGlyph>
          AI can explain how this organism behaves or suggest names for it.
        </EmptyState>
      )}
      <div role="log" aria-label="AI results">
        {turns.length > 0 && (
          <TurnList>
            {turns.map((turn) => (
              <Turn key={turn.id} data-turn={turn.from}>
                <TurnLabel>{turn.label}</TurnLabel>
                {turnBody(turn.content)}
              </Turn>
            ))}
          </TurnList>
        )}
      </div>
    </Root>
  );
}
