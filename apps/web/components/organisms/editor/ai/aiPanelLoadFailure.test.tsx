import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createFakeDesigner, createFakeRepositories } from '@gol/test-utils';
import { expect, it, vi } from 'vitest';
import OrganismEditorModal from '../OrganismEditorModal';

// In a file of its own: the module registry keeps a panel that another test loaded.
vi.mock('./AiTabPanel', () => {
  throw new Error('chunk not reachable');
});

it('a ✨ AI panel that cannot be loaded leaves the Editor and its unsaved draft (Decision L.1)', async () => {
  const user = userEvent.setup();
  render(
    <OrganismEditorModal
      designer={createFakeDesigner({})}
      availability={{ status: null, reportBudgetExhausted: vi.fn() }}
      open
      origin="library"
      organism={null}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      library={[]}
      battleSummaries={[]}
      organisms={createFakeRepositories().organisms}
    />,
  );
  const name = screen.getByRole('textbox', { name: 'Organism Name' });
  await user.type(name, 'Unsaved');
  await user.click(screen.getByRole('tab', { name: '✨ AI' }));

  expect(
    await screen.findByText(/✨ AI could not be loaded\. Your organism is safe/),
  ).toBeInTheDocument();
  expect(name).toHaveValue('Unsaved');
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
});

it('a request that is running when the load fails is stopped, and the ✨ triggers say why (Story 8.8)', async () => {
  const user = userEvent.setup();
  const designer = createFakeDesigner({});
  const signals: AbortSignal[] = [];
  vi.spyOn(designer, 'suggestNames').mockImplementation((_input, signal) => {
    signals.push(signal as AbortSignal);
    return new Promise(() => {});
  });
  render(
    <OrganismEditorModal
      designer={designer}
      availability={{ status: null, reportBudgetExhausted: vi.fn() }}
      open
      origin="library"
      organism={null}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      library={[]}
      battleSummaries={[]}
      organisms={createFakeRepositories().organisms}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'Suggest names' });
  await user.click(trigger);
  await waitFor(() =>
    expect(trigger).toHaveAccessibleDescription(
      '✨ AI could not be loaded. Save your organism, then reload the page.',
    ),
  );
  expect(signals.map(({ aborted }) => aborted)).toEqual([true]);
});
