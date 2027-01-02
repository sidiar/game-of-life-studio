import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ReplaceDraftDialog from './ReplaceDraftDialog';

function mount() {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(<ReplaceDraftDialog open onCancel={onCancel} onConfirm={onConfirm} />);
  const dialog = screen.getByRole('dialog', { name: 'Replace this draft?' });
  const button = (name: string) => screen.getByRole('button', { name });
  return { onCancel, onConfirm, dialog, button };
}

describe('ReplaceDraftDialog', () => {
  it('says what is replaced, with Cancel first and focused', () => {
    const { dialog, button } = mount();
    expect(dialog).toHaveAccessibleDescription(/replaces all of it: name, colour and rules\.$/);
    expect(screen.getAllByRole('button')).toEqual([button('Cancel'), button('Replace')]);
    expect(button('Cancel')).toHaveFocus();
  });

  it('ignores Replace and the backdrop until it has opened', async () => {
    const { dialog, button, onCancel, onConfirm } = mount();
    const backdrop = document.querySelector('.MuiDialog-container')!;
    fireEvent.click(button('Replace'));
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    await waitFor(() => expect(dialog).toHaveAttribute('data-entered', ''));
    fireEvent.click(button('Replace'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
