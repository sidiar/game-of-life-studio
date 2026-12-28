import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { OrganismDesigner } from '@gol/designer';
import { createFakeDesigner } from '@gol/test-utils';
import BattleRoute from './(battle)/battle/page';
import NewBattleRoute from './(battle)/battle/new/page';
import OrganismsPage from './(gallery)/organisms/page';

/**
 * Story 8.6 (AC2, Decision L.3): the three pages that mount the Editor call `createDesigner()` once
 * and pass that instance down. The children are replaced: this is about what a page hands over.
 */
const seen = vi.hoisted(() => ({ designers: [] as unknown[], createDesigner: vi.fn() }));
vi.mock('@/lib/designerFactory', () => ({ createDesigner: seen.createDesigner }));
vi.mock('@/components/organisms/OrganismLibrary', () => ({
  default: ({ designer }: { designer: OrganismDesigner }) => {
    seen.designers.push(designer);
    return null;
  },
}));
vi.mock('@/components/battle/BattlePage', () => ({
  default: ({ designer }: { designer: OrganismDesigner }) => {
    seen.designers.push(designer);
    return null;
  },
  BattleLoading: () => null,
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('id=x') }));

afterEach(() => {
  seen.designers.length = 0;
  seen.createDesigner.mockReset();
  localStorage.clear();
});

describe('the page boundaries create one designer each', () => {
  it.each<[string, ComponentType]>([
    ['/organisms', OrganismsPage],
    ['/battle', BattleRoute],
    ['/battle/new', NewBattleRoute],
  ])('%s', async (_route, Page) => {
    seen.createDesigner.mockImplementation(() => createFakeDesigner({}));
    const { rerender } = render(<Page />);
    rerender(<Page />);

    expect(seen.createDesigner).toHaveBeenCalledTimes(1);
    expect(seen.designers.length).toBeGreaterThan(0);
    for (const designer of seen.designers) {
      expect(designer).toBe(seen.createDesigner.mock.results[0].value);
    }
  });
});
