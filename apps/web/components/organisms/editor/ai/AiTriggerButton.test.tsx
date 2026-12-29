import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import AiTriggerButton, { type AiTriggerButtonProps } from './AiTriggerButton';

const TOO_MANY = 'This organism has too many rules for the AI designer';
const BLOCK = { kind: 'size', block: 'too_many_rules' } as const;

const button = (props: Partial<AiTriggerButtonProps> = {}) => (
  <AiTriggerButton
    label="Suggest names"
    variant="icon"
    block={null}
    onTrigger={vi.fn()}
    {...props}
  />
);

describe('AiTriggerButton', () => {
  it.each([
    ['icon', 'Suggest names'],
    ['labelled', '✨ Suggest names'],
  ] as const)('%s: runs its action on a click, with no reason', async (variant, name) => {
    const onTrigger = vi.fn();
    render(button({ variant, onTrigger }));
    const trigger = screen.getByRole('button', { name });
    expect(trigger).toHaveAccessibleName(name);
    expect(trigger).not.toHaveAttribute('aria-disabled');
    expect(trigger).not.toHaveAttribute('aria-describedby');
    await userEvent.click(trigger);
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['icon', 'Suggest names'],
    ['labelled', '✨ Suggest names'],
  ] as const)(
    '%s, blocked: a keyboard reaches it and its reason, and it does nothing',
    async (variant, name) => {
      const user = userEvent.setup();
      const onTrigger = vi.fn();
      render(button({ variant, onTrigger, block: BLOCK }));
      const trigger = screen.getByRole('button');
      // Its own name, not the reason, which MUI's Tooltip would make of it.
      expect(trigger).toHaveAccessibleName(name);
      expect(trigger).toHaveAttribute('aria-disabled', 'true');
      expect(trigger).toHaveAccessibleDescription(TOO_MANY);
      await user.tab();
      expect(trigger).toHaveFocus();
      expect(await screen.findByRole('tooltip')).toHaveTextContent(TOO_MANY);
      await user.keyboard('{Enter}');
      await user.click(trigger);
      expect(onTrigger).not.toHaveBeenCalled();
    },
  );

  it('blocked: a tap shows the reason, without a long press', async () => {
    render(button({ block: BLOCK }));
    fireEvent.touchStart(screen.getByRole('button'));
    expect(await screen.findByRole('tooltip', {}, { timeout: 300 })).toHaveTextContent(TOO_MANY);
  });

  it('names the icon in a tooltip; the labelled one needs none', async () => {
    const user = userEvent.setup();
    const { rerender } = render(button());
    await user.hover(screen.getByRole('button'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('✨ Suggest names');
    rerender(button({ variant: 'labelled' }));
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });

  it('blocked: Escape closes the tooltip first, and reaches the dialog only after that', async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    render(
      // Stands in for the dialog.
      <div onKeyDown={(event) => event.key === 'Escape' && onEscape()}>
        {button({ block: BLOCK })}
      </div>,
    );
    await user.tab();
    await screen.findByRole('tooltip');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(onEscape).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('enabled: the first Escape reaches the dialog, tooltip open or not', async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    render(<div onKeyDown={(event) => event.key === 'Escape' && onEscape()}>{button()}</div>);
    await user.tab();
    await screen.findByRole('tooltip');
    await user.keyboard('{Escape}');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it.each([[null], [BLOCK]])('has no axe violations (block: %o)', async (block) => {
    const { container } = render(button({ block }));
    expect((await axe(container)).violations).toEqual([]);
  });
});
