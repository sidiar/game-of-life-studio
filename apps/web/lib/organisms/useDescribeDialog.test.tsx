import { act, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DescribeHandoff,
  DescribeOrganismDialogProps,
} from '@/components/organisms/DescribeOrganismDialog';
import { useDescribeDialog, type DescribeDialog } from './useDescribeDialog';

/** The window's lifecycle, with a dialog of one line; the real one is `libraryDescribe.test.tsx`'s. */

vi.mock('@/components/organisms/DescribeOrganismDialog', () => ({
  default: ({ open }: { open: boolean }) => <div role="dialog">{open ? 'open' : 'fading'}</div>,
}));

const HANDOFF = { mismatch: false } as DescribeHandoff;
let hook: DescribeDialog;
const onDraft = vi.fn();
const onReleased = vi.fn();

function Host({ blocked = false }: { blocked?: boolean }) {
  const describe = useDescribeDialog({ blocked, onDraft, onReleased });
  useLayoutEffect(() => {
    hook = describe;
  });
  return (
    <>
      <button data-describe-organism="">trigger</button>
      <input aria-label="elsewhere" />
      {describe.Dialog !== null && describe.mounted && (
        <describe.Dialog {...({ ...describe.dialogProps } as DescribeOrganismDialogProps)} />
      )}
    </>
  );
}
const trigger = () => screen.getByRole('button', { name: 'trigger' });
const dialog = () => screen.queryByRole('dialog');
async function opened() {
  act(() => hook.request());
  await waitFor(() => expect(dialog()).toHaveTextContent('open'));
}
const exit = () => act(() => hook.dialogProps.onExited?.());

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useDescribeDialog', () => {
  it('shows nothing until the code has loaded, and the window is already taken', async () => {
    render(<Host />);
    act(() => hook.request());
    expect(hook.isWindowActive()).toBe(true);
    expect(dialog()).toBeNull();
    await waitFor(() => expect(dialog()).toHaveTextContent('open'));
  });

  it('Cancel fades, then gives the focus back to the trigger', async () => {
    render(<Host />);
    await opened();
    act(() => hook.dialogProps.onCancel());
    expect(dialog()).toHaveTextContent('fading');
    expect(hook.isWindowActive()).toBe(true);
    exit();
    expect(dialog()).toBeNull();
    expect(hook.isWindowActive()).toBe(false);
    expect(trigger()).toHaveFocus();
    expect(onReleased).toHaveBeenCalledTimes(1);
    expect(onDraft).not.toHaveBeenCalled();
    // And opens again, from the code it has.
    act(() => hook.request());
    expect(dialog()).toHaveTextContent('open');
  });

  it('leaves the focus where the user has put it', async () => {
    render(<Host />);
    await opened();
    act(() => hook.dialogProps.onCancel());
    screen.getByRole('textbox').focus();
    exit();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('hands a draft over only once the dialog has left, and moves no focus (AC2)', async () => {
    render(<Host />);
    await opened();
    act(() => hook.dialogProps.onDrafted(HANDOFF));
    expect(dialog()).toHaveTextContent('fading');
    expect(onDraft).not.toHaveBeenCalled();
    exit();
    expect(onDraft.mock.calls).toEqual([[HANDOFF]]);
    expect(onReleased).not.toHaveBeenCalled();
    expect(trigger()).not.toHaveFocus();
  });

  it('a Cancel during the fade after a draft still wins', async () => {
    render(<Host />);
    await opened();
    act(() => hook.dialogProps.onDrafted(HANDOFF));
    act(() => hook.dialogProps.onCancel());
    exit();
    expect(onDraft).not.toHaveBeenCalled();
    expect(trigger()).toHaveFocus();
  });

  it('does nothing while it is blocked', () => {
    render(<Host blocked />);
    act(() => hook.request());
    expect(hook.isWindowActive()).toBe(false);
  });
});
