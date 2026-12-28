'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { styled } from '@mui/material/styles';
import type { AiTurn } from '@/lib/designer/aiSession';
import { availabilityMessage, failureMessage } from '@/lib/designer/designerCopy';
import type { DesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import type { AiTriggerBlock } from '@/lib/designer/useNameSuggestions';
import AiTriggerButton from './AiTriggerButton';

/**
 * The content of the Editor's ✨ AI tab (Story 8.7, RFC-009 Decision 10). Mock:
 * `clinical-lab-theme/ai-features.html:169-203, 327-331`.
 *
 * It runs no action: the empty state's shortcuts repeat the Column 1 triggers, and what they do is
 * the modal's (Story 8.8's Suggest names; Explain comes with Story 8.13).
 */
export interface AiTabPanelProps {
  availability: DesignerAvailability;
  /** Newest last. */
  turns: readonly AiTurn[];
  /** Whether the tab is showing: a panel that is `hidden` cannot be scrolled. */
  active: boolean;
  /** The Suggest names shortcut: the same block as the Name ✨, so the two cannot disagree. */
  suggestNames: { block: AiTriggerBlock | null; onRequest(): void };
  onPickName(turnId: string, name: string): void;
  /** The unsaved name, which marks the suggestion it equals. */
  currentName: string;
}

/** How far from the end, in px, still counts as being at the end. */
const AT_END_PX = 8;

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

// `.opts`.
const Shortcuts = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
  marginTop: '16px',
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

// `.name-picks`, `.name-pick`. `--gol-border-control`, not the mock's decorative border: it is the
// button's only boundary (SC 1.4.11).
const NamePicks = styled('ul')({
  listStyle: 'none',
  margin: '8px 0 0',
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
});
const NamePick = styled('button')({
  width: '100%',
  textAlign: 'left',
  background: 'var(--gol-bg-hover)',
  border: '1px solid var(--gol-border-control)',
  color: 'var(--gol-text-primary)',
  padding: '8px 10px',
  fontSize: '13px',
  fontFamily: 'inherit',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  '&:hover': {
    borderColor: 'var(--gol-ai)',
  },
  '&[aria-pressed="true"]': {
    borderColor: 'var(--gol-ai)',
    color: 'var(--gol-ai)',
  },
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
});
const InName = styled('span')({
  marginLeft: '8px',
  fontSize: '10px',
});

type TurnBodyProps = { turn: AiTurn } & Pick<AiTabPanelProps, 'onPickName' | 'currentName'>;

// No `default`: a content kind added to the union is a compile error here.
function TurnBody({ turn, onPickName, currentName }: TurnBodyProps): React.JSX.Element {
  const { id, content } = turn;
  switch (content.kind) {
    case 'text':
      return <>{content.text}</>;
    case 'progress':
      return <Progress>{content.text}</Progress>;
    case 'failure':
      return <>{failureMessage(content.outcome, content.retryAfterSeconds)}</>;
    case 'names':
      if (content.names.length === 0) {
        return <>Those names are already in your library. Ask again for new ones.</>;
      }
      return (
        <>
          Pick one to use it. It fills the Name field and isn&apos;t saved until you click Save.
          <NamePicks>
            {content.names.map((name) => (
              <li key={name}>
                <NamePick
                  type="button"
                  aria-pressed={name === currentName}
                  onClick={() => onPickName(id, name)}
                >
                  {name}
                  {/* Hidden: `aria-pressed` says it already, and the button keeps its name. */}
                  {name === currentName && <InName aria-hidden="true">✓ in Name</InName>}
                </NamePick>
              </li>
            ))}
          </NamePicks>
        </>
      );
  }
}

export default function AiTabPanel({
  availability,
  turns,
  active,
  suggestNames,
  onPickName,
  currentName,
}: AiTabPanelProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const message = availabilityMessage(availability.status);
  const count = turns.length;
  const lastContent = turns.at(-1)?.content;

  /** The panel around this component: the scroll container, and what holds the focus for it. */
  const scroller = () => rootRef.current?.closest<HTMLElement>('[role="tabpanel"]') ?? null;

  // Whether the user was at the end when they last scrolled. Content that grows fires no scroll
  // event, so this still says where they were before it did.
  const atEndRef = useRef(true);
  useEffect(() => {
    const panel = scroller();
    if (panel === null) return;
    const onScroll = () => {
      // Hidden: it has no size, and its position says nothing.
      if (panel.clientHeight === 0) return;
      atEndRef.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight <= AT_END_PX;
    };
    panel.addEventListener('scroll', onScroll);
    return () => panel.removeEventListener('scroll', onScroll);
  }, []);

  // To the end when a turn is added, and when the last one settles under a user who was at the end:
  // one who scrolled back is not moved. An arrival while the tab was hidden waits for the tab to
  // show: a `display: none` box has no scroll position to set, and it is the new result the user
  // opens the tab for.
  //
  // ⚠️ A LAYOUT effect: the browser reports an earlier scroll a frame late, and one that lands between
  // the commit that grew the content and a passive effect would read as the user having scrolled back.
  const seenRef = useRef<{ count: number; content?: AiTurn['content'] }>({ count: 0 });
  const arrivedRef = useRef(false);
  useLayoutEffect(() => {
    const seen = seenRef.current;
    seenRef.current = { count, content: lastContent };
    const settled = lastContent !== seen.content && (!active || atEndRef.current);
    if (count !== seen.count || settled) arrivedRef.current = true;
    if (!active || !arrivedRef.current) return;
    arrivedRef.current = false;
    const panel = scroller();
    if (panel === null) return;
    panel.scrollTop = panel.scrollHeight;
    atEndRef.current = true;
  }, [active, count, lastContent]);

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
          <Shortcuts>
            <AiTriggerButton
              label="Suggest names"
              variant="labelled"
              block={suggestNames.block}
              onTrigger={() => {
                // The first turn removes this button: without this the focus falls out of the tab.
                scroller()?.focus();
                suggestNames.onRequest();
              }}
            />
          </Shortcuts>
        </EmptyState>
      )}
      <div role="log" aria-label="AI results">
        {turns.length > 0 && (
          <TurnList>
            {turns.map((turn) => (
              <Turn key={turn.id} data-turn={turn.from}>
                <TurnLabel>{turn.label}</TurnLabel>
                <TurnBody turn={turn} onPickName={onPickName} currentName={currentName} />
              </Turn>
            ))}
          </TurnList>
        )}
      </div>
    </Root>
  );
}
