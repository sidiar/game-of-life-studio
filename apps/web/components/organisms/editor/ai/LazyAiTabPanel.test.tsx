import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const EMPTY = /AI can explain how this organism behaves/;

/** A fresh module, and how often it asked for the panel's. */
async function lazyPanel({ fails = false } = {}) {
  vi.resetModules();
  const loads = vi.fn();
  vi.doMock('./AiTabPanel', async (importOriginal) => {
    loads();
    if (fails) throw new Error('chunk not reachable');
    return importOriginal();
  });
  const { default: LazyAiTabPanel } = await import('./LazyAiTabPanel');
  const element = (wanted: boolean) => (
    <LazyAiTabPanel wanted={wanted} active={wanted} availability={{ status: null }} turns={[]} />
  );
  return { element, loads };
}

afterEach(() => {
  vi.doUnmock('./AiTabPanel');
  vi.resetModules();
});

describe('LazyAiTabPanel', () => {
  it('asks for nothing until the tab has been opened, then says it is loading', async () => {
    const { element, loads } = await lazyPanel();
    const { container, rerender } = render(element(false));
    expect(container).toBeEmptyDOMElement();
    expect(loads).not.toHaveBeenCalled();

    rerender(element(true));
    expect(screen.getByRole('status')).toHaveTextContent('Loading ✨ AI…');
    expect(await screen.findByText(EMPTY)).toBeInTheDocument();
    expect(loads).toHaveBeenCalledTimes(1);
  });

  it('turns a failed load into a message', async () => {
    const { element } = await lazyPanel({ fails: true });
    render(element(true));
    expect(
      await screen.findByText(
        '✨ AI could not be loaded. Your organism is safe; save it, then reload the page.',
      ),
    ).toBeInTheDocument();
  });
});
