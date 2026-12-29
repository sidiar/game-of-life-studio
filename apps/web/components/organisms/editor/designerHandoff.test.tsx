import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createFakeDesigner,
  createFakeRepositories,
  createMockWorkspace,
  MOCK_BATTLE_IDS,
} from '@gol/test-utils';
import type { DesignerStatus } from '@gol/designer';
import BattlePage from '@/components/battle/BattlePage';
import OrganismLibrary from '@/components/organisms/OrganismLibrary';
import type { OrganismEditorModalProps } from './OrganismEditorModal';

/**
 * Story 8.6 (AC2, Decision L.3): each component that mounts the Editor hands it the port it was
 * given, and the answer the port gave it about its availability (Story 8.7). The modal is replaced
 * so that its props can be read: the real one could not show which instance arrived. The fake is
 * strict for everything but `status()`: a request here would throw.
 */
/** The whole object: an answer, and the one function a request reports to (Story 8.8). */
const availabilityOf = (status: DesignerStatus) => ({
  status,
  reportBudgetExhausted: expect.any(Function),
});

const modal = vi.hoisted(() => ({ props: [] as OrganismEditorModalProps[] }));
vi.mock('./OrganismEditorModal', () => ({
  default: (props: OrganismEditorModalProps) => {
    modal.props.push(props);
    return <div data-testid="editor" />;
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  modal.props.length = 0;
});

describe('the designer port reaches <OrganismEditorModal>', () => {
  it('from <OrganismLibrary>', async () => {
    const designer = createFakeDesigner({ statusFallback: { status: 'available' } });
    const { organisms, battles, ...store } = createFakeRepositories(createMockWorkspace());
    render(
      <OrganismLibrary
        organisms={organisms}
        battles={battles}
        designer={designer}
        seedStatus="ready"
        workspace={store}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: '+ Create New Organism' }));
    await screen.findByTestId('editor');
    expect(modal.props.at(-1)?.designer).toBe(designer);
    expect(new Set(designer.calls.map(({ method }) => method))).toEqual(new Set(['status']));
    // The answer arrives in a render of its own, once the check's promise has settled.
    await waitFor(() =>
      expect(modal.props.at(-1)?.availability).toEqual(availabilityOf({ status: 'available' })),
    );
  });

  it('from <BattlePage>', async () => {
    const designer = createFakeDesigner({ statusFallback: { status: 'available' } });
    render(
      <BattlePage
        repositories={createFakeRepositories(createMockWorkspace())}
        designer={designer}
        battleId={MOCK_BATTLE_IDS.battleA}
      />,
    );
    const create = await screen.findByRole('button', { name: /Create New Organism/ });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    await screen.findByTestId('editor');
    expect(modal.props.at(-1)?.designer).toBe(designer);
    expect(new Set(designer.calls.map(({ method }) => method))).toEqual(new Set(['status']));
    // The answer arrives in a render of its own, once the check's promise has settled.
    await waitFor(() =>
      expect(modal.props.at(-1)?.availability).toEqual(availabilityOf({ status: 'available' })),
    );
  });

  // On a battle page the Editor is the only surface, so closing it drops the answer (second
  // review, decision 2): the hook's own tests prove the rule, this proves `mounted` is what feeds it.
  it('from <BattlePage>, an Editor opened again starts with no answer', async () => {
    const unavailable: DesignerStatus = { status: 'unavailable' };
    const designer = createFakeDesigner({ status: [unavailable] });
    render(
      <BattlePage
        repositories={createFakeRepositories(createMockWorkspace())}
        designer={designer}
        battleId={MOCK_BATTLE_IDS.battleA}
      />,
    );
    const create = await screen.findByRole('button', { name: /Create New Organism/ });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    await waitFor(() =>
      expect(modal.props.at(-1)?.availability).toEqual(availabilityOf(unavailable)),
    );

    // The second check never answers, so every render of the reopened Editor is one before it.
    const status = vi.spyOn(designer, 'status').mockReturnValue(new Promise(() => {}));
    const editor = modal.props.at(-1);
    act(() => {
      editor?.onClose();
      editor?.onExited?.();
    });
    await waitFor(() => expect(screen.queryByTestId('editor')).toBeNull());
    modal.props.length = 0;
    await userEvent.click(screen.getByRole('button', { name: /Create New Organism/ }));
    await screen.findByTestId('editor');
    await waitFor(() => expect(status).toHaveBeenCalledTimes(1));
    expect(modal.props.length).toBeGreaterThan(0);
    expect(modal.props.map(({ availability }) => availability.status)).toEqual(
      modal.props.map(() => null),
    );
  });
});
