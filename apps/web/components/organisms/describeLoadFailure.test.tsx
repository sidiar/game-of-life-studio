import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createFakeDesigner, createFakeRepositories, createMockWorkspace } from '@gol/test-utils';
import { expect, it, vi } from 'vitest';
import { DESCRIBE_LOAD_FAILED } from '@/lib/designer/availabilityCopy';
import OrganismLibrary from './OrganismLibrary';

// A file of its own: the mock that fails the import is for the whole module.
vi.mock('./DescribeOrganismDialog', () => {
  throw new Error('offline');
});
vi.setConfig({ testTimeout: 30_000 });

it('a dialog that cannot be loaded turns the trigger off with its reason, and nothing else (AC6)', async () => {
  const user = userEvent.setup();
  const { organisms, battles, ...store } = createFakeRepositories(createMockWorkspace());
  render(
    <OrganismLibrary
      designer={createFakeDesigner({ statusFallback: { status: 'available' } })}
      organisms={organisms}
      battles={battles}
      seedStatus="ready"
      workspace={store}
    />,
  );
  await screen.findByRole('list', { name: 'Organisms' });
  const trigger = screen.getByRole('button', { name: '✨ Describe an Organism' });
  await user.click(trigger);
  await waitFor(() => expect(trigger).toHaveAttribute('aria-disabled', 'true'));
  expect(trigger).toHaveAccessibleDescription(DESCRIBE_LOAD_FAILED);
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: '+ Create New Organism' }));
  expect(
    await screen.findByRole('dialog', { name: 'Organism Editor' }, { timeout: 10_000 }),
  ).toBeInTheDocument();
});
