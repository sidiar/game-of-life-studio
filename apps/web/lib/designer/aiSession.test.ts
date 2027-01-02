import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  aiSessionReducer,
  createAiSession,
  describeDraftTurn,
  describePromptTurn,
  useAiSession,
  type AiSessionAction,
  type AiSessionState,
  type AiTurn,
  type AiTurnContent,
  type EditorSideTab,
} from './aiSession';

const text: AiTurnContent = { kind: 'text', text: 'Five names' };
const progress: AiTurnContent = { kind: 'progress', text: 'Thinking of names' };
const names: AiTurnContent = { kind: 'names', names: ['Reef'] };
const explaining: AiTurnContent = {
  kind: 'explanation',
  warnings: [],
  explanation: { state: 'running' },
};
const explained: AiTurnContent = {
  kind: 'explanation',
  warnings: [],
  explanation: { state: 'not_sent' },
};
const failure: AiTurnContent = { kind: 'failure', action: 'names', outcome: 'timeout' };

const turn = (id: string, from: AiTurn['from'], content: AiTurnContent): AiTurn => ({
  id,
  from,
  label: from === 'ai' ? '✨ AI' : 'You',
  content,
});
const run = (state: AiSessionState, ...actions: AiSessionAction[]) =>
  actions.reduce(aiSessionReducer, state);

describe('aiSessionReducer: turns', () => {
  it('keeps them newest last', () => {
    const { turns } = run(
      createAiSession('ai'),
      { type: 'addTurn', turn: turn('a', 'user', text) },
      { type: 'addTurn', turn: turn('b', 'ai', progress) },
      { type: 'addTurn', turn: turn('c', 'user', text) },
    );
    expect(turns.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  it('settles a turn in place, keeping its label and its position', () => {
    const { turns } = run(
      createAiSession('ai'),
      { type: 'addTurn', turn: turn('a', 'ai', progress) },
      { type: 'addTurn', turn: turn('b', 'user', text) },
      { type: 'settleTurn', id: 'a', content: failure },
    );
    expect(turns).toEqual([turn('a', 'ai', failure), turn('b', 'user', text)]);
  });

  it('replaces the label too when it is given one', () => {
    const { turns } = run(
      createAiSession('ai'),
      { type: 'addTurn', turn: turn('a', 'ai', progress) },
      { type: 'settleTurn', id: 'a', content: names, label: '✨ AI · names' },
    );
    expect(turns).toEqual([{ ...turn('a', 'ai', names), label: '✨ AI · names' }]);
  });

  it('ignores an unknown id: the same state, and no dot', () => {
    const state = createAiSession('preview');
    expect(run(state, { type: 'settleTurn', id: 'gone', content: text })).toBe(state);
  });
});

describe('aiSessionReducer: the dot (AC4)', () => {
  const cases: [string, EditorSideTab, AiTurn['from'], AiTurnContent, boolean][] = [
    ['a result', 'preview', 'ai', text, true],
    ['a failure', 'preview', 'ai', failure, true],
    ['names', 'preview', 'ai', names, true],
    ['progress', 'preview', 'ai', progress, false],
    ['an explanation that still runs', 'preview', 'ai', explaining, false],
    ['an explanation that ended', 'preview', 'ai', explained, true],
    ['a user turn', 'preview', 'user', text, false],
    ['a result', 'ai', 'ai', text, false],
    ['a failure', 'ai', 'ai', failure, false],
  ];

  it.each(cases)('%s added while %s shows', (_label, tab, from, content, dot) => {
    const state = run(createAiSession(tab), {
      type: 'addTurn',
      turn: turn('a', from, content),
    });
    expect(state.hasNew).toBe(dot);
  });

  it.each(cases)('%s settled while %s shows', (_label, tab, from, content, dot) => {
    const state = run(
      createAiSession(tab),
      { type: 'addTurn', turn: turn('a', from, progress) },
      { type: 'settleTurn', id: 'a', content },
    );
    expect(state.hasNew).toBe(dot);
  });

  it('stays until the ✨ AI tab opens, whatever arrives after it', () => {
    const lit = run(
      createAiSession('preview'),
      { type: 'addTurn', turn: turn('a', 'ai', text) },
      { type: 'addTurn', turn: turn('b', 'user', text) },
      { type: 'selectTab', tab: 'preview' },
    );
    expect(lit.hasNew).toBe(true);
    const opened = run(lit, { type: 'selectTab', tab: 'ai' });
    expect(opened.hasNew).toBe(false);
    expect(run(opened, { type: 'selectTab', tab: 'preview' }).hasNew).toBe(false);
  });
});

describe('aiSessionReducer: aiOpened', () => {
  it('is set by the first opening and stays set', () => {
    const start = createAiSession('preview');
    expect(start.aiOpened).toBe(false);
    const opened = run(start, { type: 'selectTab', tab: 'ai' });
    expect(opened.aiOpened).toBe(true);
    expect(run(opened, { type: 'selectTab', tab: 'preview' }).aiOpened).toBe(true);
  });

  it('is set from the start in a session that opens on the ✨ AI tab', () => {
    expect(createAiSession('ai')).toMatchObject({ tab: 'ai', aiOpened: true });
  });
});

describe('useAiSession', () => {
  it.each([
    [progress, names],
    [explaining, explained],
  ])('is busy while a turn runs, and not after (%o)', (running, ended) => {
    const { result } = renderHook(() => useAiSession());
    expect(result.current.busy).toBe(false);
    act(() => result.current.addTurn(turn('a', 'ai', running)));
    act(() => result.current.addTurn(turn('b', 'ai', failure)));
    expect(result.current.busy).toBe(true);
    act(() => result.current.settleTurn('a', ended));
    expect(result.current.busy).toBe(false);
  });

  it('starts on Preview & Test with no turns, and a new mount starts again', () => {
    const { result, unmount } = renderHook(() => useAiSession());
    expect(result.current).toMatchObject({ tab: 'preview', turns: [], hasNew: false });
    act(() => {
      result.current.addTurn(turn('a', 'ai', progress));
      result.current.settleTurn('a', text);
    });
    expect(result.current).toMatchObject({ turns: [turn('a', 'ai', text)], hasNew: true });
    act(() => result.current.selectTab('ai'));
    expect(result.current).toMatchObject({ tab: 'ai', hasNew: false });
    unmount();
    expect(renderHook(() => useAiSession()).result.current.turns).toEqual([]);
  });
});

describe('a Describe session (Story 8.16)', () => {
  const prompt = describePromptTurn('p', 'A reef that spreads slowly');

  it('the draft turn is an ✨ AI turn that carries the report (Story 8.17)', () => {
    const report = { name: 'Reef', ruleCount: 2, claims: [], mismatches: [] };
    const draft = describeDraftTurn('d', report);
    expect(draft).toEqual({
      id: 'd',
      from: 'ai',
      label: '✨ AI · draft',
      content: { kind: 'draft', report },
    });
    // A result, and one that was there from the start: no dot, nothing running.
    expect(createAiSession('ai', [prompt, draft]).hasNew).toBe(false);
    expect(run(createAiSession('preview'), { type: 'addTurn', turn: draft }).hasNew).toBe(true);
  });

  it('the prompt turn is a user turn, labelled as in the mock', () => {
    expect(prompt).toEqual({
      id: 'p',
      from: 'user',
      label: 'You · ✨ Describe',
      content: { kind: 'text', text: 'A reef that spreads slowly' },
    });
  });

  it('starts with its turns: nothing new, nothing running, the panel wanted', () => {
    const { result } = renderHook(() => useAiSession('ai', [prompt]));
    expect(result.current).toMatchObject({
      tab: 'ai',
      turns: [prompt],
      hasNew: false,
      aiOpened: true,
      busy: false,
    });
    act(() => result.current.addTurn(turn('a', 'ai', names)));
    expect(result.current.turns).toEqual([prompt, turn('a', 'ai', names)]);
  });

  it('without arguments a session is what it was', () => {
    expect(createAiSession('preview')).toEqual({
      tab: 'preview',
      turns: [],
      hasNew: false,
      aiOpened: false,
    });
  });
});
