import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createNewOrganismDraft } from '@/lib/organisms/organismDraft';
import { useGeneratedDraft } from './useGeneratedDraft';

const FIRST = createNewOrganismDraft([]);
const second = { ...FIRST, name: 'Second' };
const third = { ...FIRST, name: 'Third' };

const mount = (prompt: string | null) => renderHook(() => useGeneratedDraft(FIRST, prompt));

describe('useGeneratedDraft', () => {
  it('starts at the opening prompt, or with no history outside a session', () => {
    expect(mount('a reef').result.current).toMatchObject({
      lastGenerated: FIRST,
      history: ['a reef'],
    });
    expect(mount(null).result.current.history).toEqual([]);
  });

  it('adds each follow-up, and starts again at the prompt of a whole new draft', () => {
    const { result } = mount('a reef');
    act(() => result.current.refined(second, 'slower'));
    expect(result.current).toMatchObject({
      lastGenerated: second,
      history: ['a reef', 'slower'],
    });
    act(() => result.current.regenerated(third, 'a maze'));
    expect(result.current).toMatchObject({ lastGenerated: third, history: ['a maze'] });
  });
});
