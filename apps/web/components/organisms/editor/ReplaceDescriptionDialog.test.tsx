import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import ReplaceDescriptionDialog, {
  type ReplaceDescriptionDialogProps,
} from './ReplaceDescriptionDialog';

function mount(overrides: Partial<ReplaceDescriptionDialogProps> = {}) {
  const props = {
    open: true,
    text: 'It <b>grows</b>.',
    onCancel: vi.fn(),
    onConfirm: vi.fn(),
    onExited: vi.fn(),
    ...overrides,
  };
  const { rerender } = render(<ReplaceDescriptionDialog {...props} />);
  return { ...props, close: () => rerender(<ReplaceDescriptionDialog {...props} open={false} />) };
}
const dialog = () => screen.getByRole('dialog', { name: 'Replace description?' });
const entered = () => waitFor(() => expect(dialog()).toHaveAttribute('data-entered', ''));

describe('ReplaceDescriptionDialog', () => {
  it('shows the new text, as text, with Cancel first and focused', async () => {
    mount();
    expect(dialog()).toHaveAccessibleDescription(
      'The current description will be replaced with: It <b>grows</b>.',
    );
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cancel',
      'Replace',
    ]);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await entered();
    expect((await axe(document.body)).violations).toEqual([]);
  });

  it('Replace does nothing until the dialog has opened', async () => {
    const { onConfirm } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(onConfirm).not.toHaveBeenCalled();
    await entered();
    await userEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('Cancel, Escape and the backdrop cancel; a held Escape does not', async () => {
    const { onCancel, onConfirm } = mount();
    const backdrop = document.querySelector('.MuiDialog-container')!;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    fireEvent.keyDown(dialog(), { key: 'Escape', repeat: true });
    expect(onCancel).not.toHaveBeenCalled();
    await entered();
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(3);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('reports the end of its exit', async () => {
    const { onExited, close } = mount();
    close();
    expect(onExited).not.toHaveBeenCalled();
    await waitFor(() => expect(onExited).toHaveBeenCalledTimes(1));
  });
});
