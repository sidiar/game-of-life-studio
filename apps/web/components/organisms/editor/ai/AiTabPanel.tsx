'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Tooltip from '@mui/material/Tooltip';
import { styled } from '@mui/material/styles';
import {
  FACT_RUN_PROTOCOL,
  MAX_INSTRUCTION_LENGTH,
  MAX_PROMPT_LENGTH,
  type RuleWarning,
  type TaggedSentence,
} from '@gol/designer';
import type { AiTurn, AiTurnContent, DraftReport } from '@/lib/designer/aiSession';
import { availabilityMessage } from '@/lib/designer/availabilityCopy';
import {
  claimChipText,
  draftBuiltSentence,
  draftChangedSentence,
  factChipRuleIds,
  factChipText,
  failureMessage,
  mismatchNote,
  triggerBlockReason,
  warningSentence,
} from '@/lib/designer/designerCopy';
import { descriptionFromExplanation } from '@/lib/designer/explanationText';
import type { DesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import type { AiTriggerBlock } from '@/lib/designer/useNameSuggestions';
import type { RuleChecksView } from '@/lib/designer/useRuleChecks';
import AiTriggerButton from './AiTriggerButton';

/**
 * The content of the Editor's ✨ AI tab (Story 8.7, RFC-009 Decision 10). Mock:
 * `clinical-lab-theme/ai-features.html:169-203, 327-331`.
 *
 * It runs no action: the empty state's shortcuts repeat the Column 1 triggers, and what they do is
 * the modal's (Suggest names from Story 8.8, Explain from Story 8.13). Nor does it write anything: a
 * pick, a description, a new draft, a move to a rule are callbacks. The rule checks it shows without an
 * explanation (`ruleChecks`) are computed by `useRuleChecks`.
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
  /** The Explain shortcut: the same block as the Column 1 trigger. */
  explain: { block: AiTriggerBlock | null; onRequest(): void };
  /** The user wants this turn's explanation as the description. */
  onUseAsDescription(turnId: string): void;
  onTryInPreview(): void;
  onShowRule(ruleId: string): void;
  /** The unsaved description, which marks the explanation it was taken from. */
  currentDescription: string;
  /** A save is in flight: the description is not to change under it. */
  isSaving: boolean;
  /** Rule id → its position in the draft NOW, from 1: a rule may have moved since the explanation. */
  ruleNumbers: ReadonlyMap<string, number>;
  /** The rule checks by themselves, while Explain cannot be asked for. */
  ruleChecks: RuleChecksView;
  /**
   * The prompt this session was opened from, to edit and run again. Absent in every other session:
   * there the tab has no free-text input (`entry-points.md`).
   */
  describe?: DescribeInputView | null;
  /** The follow-up that changes the draft, in the same sessions as `describe` (CAP-5). */
  refine?: RefineInputView | null;
}

export interface RefineInputView {
  text: string;
  onTextChange(text: string): void;
  block: AiTriggerBlock | null;
  onSend(): void;
}

export interface DescribeInputView {
  prompt: string;
  onPromptChange(text: string): void;
  block: AiTriggerBlock | null;
  onTryAgain(): void;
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

// `.warn`. Not the mock's red tint: `--gol-danger` text is under AA on one (`themeTokens.test.ts`), so
// the block has the column's own background, a pair that is gated.
const WarningBlock = styled('div')({
  margin: '10px 0',
  padding: '9px 10px',
  borderLeft: '2px solid var(--gol-danger)',
  background: 'var(--gol-bg-secondary)',
  fontSize: '12px',
  lineHeight: 1.5,
  color: 'var(--gol-text-primary)',
  overflowWrap: 'anywhere',
});
// `.wid`.
const WarningId = styled('span')({
  display: 'block',
  marginBottom: '2px',
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: '10px',
  color: 'var(--gol-danger)',
});
// `.warn a`.
const RuleLink = styled('button')({
  padding: 0,
  border: 'none',
  background: 'transparent',
  font: 'inherit',
  color: 'inherit',
  textDecoration: 'underline',
  cursor: 'pointer',
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
});

const Sentences = styled('ul')({
  listStyle: 'none',
  margin: '10px 0 0',
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
});
// `.cite`.
const Chip = styled('span')({
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: '10px',
  color: 'var(--gol-ai)',
  borderBottom: '1px dotted var(--gol-ai)',
});

// `.turn-actions`, `.btn-mini`.
const TurnActions = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '8px',
  marginTop: '12px',
});
const MiniButton = styled('button')({
  background: 'transparent',
  border: '1px solid var(--gol-ai-border)',
  color: 'var(--gol-ai)',
  padding: '6px 10px',
  fontSize: '11px',
  fontWeight: 600,
  fontFamily: 'inherit',
  textTransform: 'uppercase',
  letterSpacing: '0.4px',
  cursor: 'pointer',
  '&:hover:not([aria-disabled="true"])': {
    background: 'var(--gol-ai-hover)',
  },
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
  '&[aria-disabled="true"]': {
    opacity: 0.6,
    cursor: 'not-allowed',
  },
});
const InDescription = styled('span')({
  marginLeft: '8px',
  fontSize: '10px',
  textTransform: 'none',
});
const Note = styled('p')({
  margin: '8px 0 0',
  fontSize: '12px',
  lineHeight: 1.5,
  color: 'var(--gol-text-secondary)',
});

// `.fact`. As wide as they are, unlike a sentence's chip: several stand in a row.
const Claims = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px 12px',
  marginTop: '8px',
});
// `.mismatch`. On the turn's own fill, with no colour of its own.
const MismatchNote = styled('div')({
  marginTop: '10px',
  paddingLeft: '10px',
  borderLeft: '2px solid var(--gol-ai)',
  fontSize: '12px',
  lineHeight: 1.5,
});

// `.ai-input`.
const DescribeRow = styled('div')({
  marginTop: '14px',
  borderTop: '1px solid var(--gol-border)',
  paddingTop: '12px',
});
const DescribeLabel = styled('label')({
  display: 'block',
  marginBottom: '6px',
  fontSize: '11px',
  color: 'var(--gol-text-secondary)',
});
const DescribePrompt = styled('textarea')({
  display: 'block',
  width: '100%',
  minHeight: '64px',
  marginBottom: '8px',
  resize: 'none',
  background: 'var(--gol-bg-hover)',
  border: '1px solid var(--gol-border-control)',
  color: 'var(--gol-text-primary)',
  padding: '10px',
  fontSize: '13px',
  fontFamily: 'inherit',
  lineHeight: 1.5,
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '-2px',
  },
});

// A text button, not a ✨ one: it only opens and closes what is under it.
const Disclosure = styled('button')({
  marginTop: '12px',
  padding: 0,
  border: 'none',
  background: 'transparent',
  fontFamily: 'inherit',
  fontSize: '11px',
  color: 'var(--gol-text-secondary)',
  textDecoration: 'underline',
  cursor: 'pointer',
  '&:focus-visible': {
    outline: '2px solid var(--gol-accent)',
    outlineOffset: '2px',
  },
});

const RuleChecks = styled('section')({
  marginBottom: '14px',
  fontSize: '13px',
  lineHeight: 1.55,
  color: 'var(--gol-text-primary)',
});
const RuleChecksLabel = styled('p')({
  margin: '0 0 4px',
  fontSize: '10px',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  color: 'var(--gol-text-secondary)',
});

const WAIT_FOR_SAVE = 'Wait until the organism is saved.';
const NO_PROBLEMS = 'Rule checks found no problems.';

type RuleLinksProps = { ruleIds: readonly string[] } & Pick<
  AiTabPanelProps,
  'ruleNumbers' | 'onShowRule'
>;

/** A button per rule, called by its position now. Its id would mean nothing, so it never shows. */
function RuleLinks({ ruleIds, ruleNumbers, onShowRule }: RuleLinksProps) {
  return ruleIds.map((id, index) => {
    const number = ruleNumbers.get(id);
    return (
      // An imported organism's list may name an id twice.
      <span key={index}>
        {' '}
        {number === undefined ? (
          'a removed rule'
        ) : (
          <RuleLink type="button" onClick={() => onShowRule(id)}>
            Rule {number}
          </RuleLink>
        )}
        {index < ruleIds.length - 1 && ','}
      </span>
    );
  });
}

type RuleLookup = Omit<RuleLinksProps, 'ruleIds'>;

function Warnings({ warnings, ...rules }: { warnings: readonly RuleWarning[] } & RuleLookup) {
  return warnings.map(({ warning, ruleIds }, index) => (
    <WarningBlock key={index} data-warning={warning}>
      <WarningId>{warning}</WarningId>
      {warningSentence(warning)}
      <RuleLinks ruleIds={ruleIds} {...rules} />
    </WarningBlock>
  ));
}

function TagChip({ tag, ...rules }: { tag: TaggedSentence['tag'] } & RuleLookup) {
  switch (tag.kind) {
    case 'fact':
      return (
        <Chip data-chip="fact">
          {factChipText(tag)}
          <RuleLinks ruleIds={factChipRuleIds(tag)} {...rules} />
        </Chip>
      );
    case 'rule':
      return (
        <Chip data-chip="rule">
          <RuleLinks ruleIds={[tag.ruleId]} {...rules} />
        </Chip>
      );
    case 'warning':
      return (
        <Chip data-chip="warning">
          {tag.warning}
          <RuleLinks ruleIds={tag.ruleIds} {...rules} />
        </Chip>
      );
  }
}

type ExplanationActions = RuleLookup &
  Pick<
    AiTabPanelProps,
    'onUseAsDescription' | 'onTryInPreview' | 'currentDescription' | 'isSaving'
  >;

/** The sentences with a chip each, and what can be done with them. */
function Explained({
  turnId,
  sentences,
  onUseAsDescription,
  onTryInPreview,
  currentDescription,
  isSaving,
  ...rules
}: { turnId: string; sentences: readonly TaggedSentence[] } & ExplanationActions) {
  const noteId = useId();
  const savingId = useId();
  const description = descriptionFromExplanation(sentences);
  const inDescription = description !== null && description.text === currentDescription;
  // Said before the click: what is left out of the description is never a surprise.
  let note: string | null = null;
  if (description === null) {
    note = 'The first sentence is too long for a description.';
  } else if (description.used < description.total) {
    note =
      description.used === 1
        ? 'Only the first sentence fits in a description.'
        : `Only the first ${description.used} of ${description.total} sentences fit in a description.`;
  }

  // A description that can never be taken has its own reason, beside the button.
  const waiting = isSaving && description !== null;
  const disabled = waiting || description === null;
  const describedBy = [note !== null && noteId, waiting && savingId].filter(Boolean).join(' ');

  return (
    <>
      <Sentences>
        {sentences.map(({ text, tag }, index) => (
          <li key={index}>
            {text} <TagChip tag={tag} {...rules} />
          </li>
        ))}
      </Sentences>
      <TurnActions>
        {/* Inside the dialog, for the reason `<AiTriggerButton>` gives. That puts it inside the log,
            unlike that button's: `aria-hidden`, or the log would announce the sentence as an addition
            on every hover. The button's description says it to a screen reader. */}
        <Tooltip
          title={waiting ? WAIT_FOR_SAVE : ''}
          enterDelay={0}
          enterTouchDelay={0}
          slotProps={{
            popper: {
              disablePortal: true,
              popperOptions: { strategy: 'fixed' },
              'aria-hidden': true,
            },
          }}
        >
          <MiniButton
            type="button"
            // Always given: MUI's Tooltip would make its title the button's name.
            aria-label="Use as description"
            // The focus comes back here after the dialog that asks (`<OrganismEditorModal>`).
            data-use-description={turnId}
            aria-pressed={inDescription}
            aria-disabled={disabled || undefined}
            aria-describedby={describedBy || undefined}
            onClick={disabled ? undefined : () => onUseAsDescription(turnId)}
          >
            Use as description
            {/* Hidden: `aria-pressed` says it already, and the button keeps its name. */}
            {inDescription && <InDescription aria-hidden="true">✓ in Description</InDescription>}
          </MiniButton>
        </Tooltip>
        <MiniButton type="button" onClick={onTryInPreview}>
          <span aria-hidden="true">▶ </span>Try it in Preview
        </MiniButton>
      </TurnActions>
      {note !== null && <Note id={noteId}>{note}</Note>}
      {/* `hidden`, which a description still reads: a text shown here is an addition to the log, and
          every explanation in it would announce its own on every save. */}
      {waiting && (
        <span id={savingId} hidden>
          {WAIT_FOR_SAVE}
        </span>
      )}
    </>
  );
}

function ExplanationTurn({
  turnId,
  content: { warnings, explanation },
  ...actions
}: {
  turnId: string;
  content: Extract<AiTurnContent, { kind: 'explanation' }>;
} & ExplanationActions) {
  const { ruleNumbers, onShowRule } = actions;
  const missing = explanation.state === 'failed' || explanation.state === 'not_sent';
  return (
    <>
      {warnings !== null && (
        <Warnings warnings={warnings} ruleNumbers={ruleNumbers} onShowRule={onShowRule} />
      )}
      {missing && warnings?.length === 0 && <Note>{NO_PROBLEMS}</Note>}
      {explanation.state === 'running' && (
        <div>
          <Progress>
            Running {FACT_RUN_PROTOCOL.seeds.length} test dishes, then explaining…
          </Progress>
        </div>
      )}
      {missing && (
        <div>
          {explanation.state === 'failed'
            ? failureMessage('explain', explanation.outcome, explanation.retryAfterSeconds)
            : triggerBlockReason({ kind: 'size', block: 'too_large' })}
        </div>
      )}
      {explanation.state === 'done' && (
        <Explained turnId={turnId} sentences={explanation.sentences} {...actions} />
      )}
    </>
  );
}

/** A changed draft claims nothing: a refine is never measured. */
function ChangedTurn({
  report,
  onTryInPreview,
}: { report: DraftReport } & Pick<AiTabPanelProps, 'onTryInPreview'>) {
  return (
    <>
      {draftChangedSentence(report)}
      <TryInPreview onTryInPreview={onTryInPreview} />
    </>
  );
}

function TryInPreview({ onTryInPreview }: Pick<AiTabPanelProps, 'onTryInPreview'>) {
  return (
    <TurnActions>
      <MiniButton type="button" onClick={onTryInPreview}>
        <span aria-hidden="true">▶ </span>Try it in Preview
      </MiniButton>
    </TurnActions>
  );
}

/** What was built, and what its measurement says of each trait it claimed (CAP-3). */
function DraftTurn({
  report,
  onTryInPreview,
}: { report: DraftReport } & Pick<AiTabPanelProps, 'onTryInPreview'>) {
  const { claims, mismatches } = report;
  return (
    <>
      {draftBuiltSentence(report)}
      {claims.length > 0 && (
        <Claims>
          {claims.map((claim) => (
            // One claim per fact: the validator refuses a second.
            <Chip key={claim.fact} data-chip="claim">
              {claimChipText(
                claim,
                mismatches.find(({ fact }) => fact === claim.fact),
              )}
            </Chip>
          ))}
        </Claims>
      )}
      {mismatches.length > 0 && (
        <MismatchNote data-mismatch-note="">{mismatchNote(mismatches)}</MismatchNote>
      )}
      <TryInPreview onTryInPreview={onTryInPreview} />
    </>
  );
}

/** The prompt of a session opened from ✨ Describe: it builds the whole draft again. */
function DescribeInput({ prompt, onPromptChange, block, onTryAgain }: DescribeInputView) {
  const promptId = useId();
  return (
    <DescribeRow>
      <DescribeLabel htmlFor={promptId}>Your description</DescribeLabel>
      <DescribePrompt
        id={promptId}
        value={prompt}
        onChange={(event) => onPromptChange(event.target.value)}
        maxLength={MAX_PROMPT_LENGTH}
      />
      <AiTriggerButton
        label="Try again"
        variant="labelled"
        block={block}
        onTrigger={onTryAgain}
        data-try-again=""
      />
    </DescribeRow>
  );
}

/** The follow-up: what to change about the draft as it stands. */
function RefineInput({ text, onTextChange, block, onSend }: RefineInputView) {
  const textId = useId();

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    // The Enter that picks an input method's suggestion is not one of ours. WebKit ends the
    // composition before that keydown, which then has only the key code 229 to tell it by.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) onSend();
  }

  return (
    <DescribeRow>
      <DescribeLabel htmlFor={textId}>What should change?</DescribeLabel>
      <DescribePrompt
        id={textId}
        value={text}
        placeholder="For example: make it spread slower"
        onChange={(event) => onTextChange(event.target.value)}
        onKeyDown={onKeyDown}
        maxLength={MAX_INSTRUCTION_LENGTH}
      />
      <AiTriggerButton
        label="Change it"
        variant="labelled"
        block={block}
        onTrigger={onSend}
        data-refine=""
      />
    </DescribeRow>
  );
}

/**
 * The prompt and "Try again", closed at first: the column has no room for two boxes. The panel stays
 * mounted while its tab is hidden, so it stays open across a tab switch.
 */
function StartOver(describe: DescribeInputView) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <div>
      <Disclosure
        type="button"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((was) => !was)}
      >
        Start over from your description
      </Disclosure>
      <div id={regionId} hidden={!open}>
        <DescribeInput {...describe} />
      </div>
    </div>
  );
}

/** The checks that need no AI, while ✨ Explain is off (Decision L.1). */
function StandingRuleChecks({ view, ...rules }: { view: RuleChecksView } & RuleLookup) {
  const labelId = useId();
  if (view === null) return null;
  return (
    <RuleChecks aria-labelledby={labelId}>
      <RuleChecksLabel id={labelId}>Rule checks · no AI needed</RuleChecksLabel>✨ Explain is off:{' '}
      {view.reason}
      {view.state === 'failed' && <Note>The rule checks could not be loaded.</Note>}
      {view.state === 'unfinished' && <Note>Finish the rules that have errors to check them.</Note>}
      {view.state === 'ready' &&
        (view.warnings.length === 0 ? (
          <Note>{NO_PROBLEMS}</Note>
        ) : (
          <Warnings warnings={view.warnings} {...rules} />
        ))}
    </RuleChecks>
  );
}

type TurnBodyProps = { turn: AiTurn } & Pick<AiTabPanelProps, 'onPickName' | 'currentName'> &
  ExplanationActions;

// No `default`: a content kind added to the union is a compile error here.
function TurnBody({ turn, onPickName, currentName, ...actions }: TurnBodyProps): React.JSX.Element {
  const { id, content } = turn;
  switch (content.kind) {
    case 'text':
      return <>{content.text}</>;
    case 'progress':
      return <Progress>{content.text}</Progress>;
    case 'failure':
      return <>{failureMessage(content.action, content.outcome, content.retryAfterSeconds)}</>;
    case 'explanation':
      return <ExplanationTurn turnId={id} content={content} {...actions} />;
    case 'draft': {
      const Draft = content.refined === true ? ChangedTurn : DraftTurn;
      return <Draft report={content.report} onTryInPreview={actions.onTryInPreview} />;
    }
    case 'names':
      if (content.names.length === 0) {
        return <>No new names this time. Ask again.</>;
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
  explain,
  onUseAsDescription,
  onTryInPreview,
  onShowRule,
  currentDescription,
  isSaving,
  ruleNumbers,
  ruleChecks,
  describe = null,
  refine = null,
}: AiTabPanelProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const message = availabilityMessage(availability.status, 'editor');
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
      <StandingRuleChecks view={ruleChecks} ruleNumbers={ruleNumbers} onShowRule={onShowRule} />
      {turns.length === 0 && (
        <EmptyState>
          <EmptyGlyph aria-hidden="true">✨</EmptyGlyph>
          AI can explain how this organism behaves or suggest names for it.
          <Shortcuts>
            <AiTriggerButton
              label="Explain this organism"
              variant="labelled"
              block={explain.block}
              onTrigger={() => {
                // The first turn removes this button: without this the focus falls out of the tab.
                scroller()?.focus();
                explain.onRequest();
              }}
            />
            <AiTriggerButton
              label="Suggest names"
              variant="labelled"
              block={suggestNames.block}
              onTrigger={() => {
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
                <TurnBody
                  turn={turn}
                  onPickName={onPickName}
                  currentName={currentName}
                  onUseAsDescription={onUseAsDescription}
                  onTryInPreview={onTryInPreview}
                  onShowRule={onShowRule}
                  currentDescription={currentDescription}
                  isSaving={isSaving}
                  ruleNumbers={ruleNumbers}
                />
              </Turn>
            ))}
          </TurnList>
        )}
      </div>
      {refine !== null && <RefineInput {...refine} />}
      {describe !== null && <StartOver {...describe} />}
    </Root>
  );
}
