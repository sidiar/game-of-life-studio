import { afterEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent, type AiEvent } from './aiEvents';

const onHost = (hostname: string) => vi.stubGlobal('location', { hostname });

afterEach(() => {
  vi.unstubAllGlobals();
  delete window.goatcounter;
  document.title = '';
});

describe('countAiEvent', () => {
  // The whole argument: without its own title count.js would send the page's, a battle's name.
  it.each<AiEvent>(['ai/use/names', 'ai/kept/names', 'ai/use/explain', 'ai/kept/explain'])(
    'counts the path and nothing the user wrote: %s',
    (event) => {
      onHost('game-of-life-studio.com');
      document.title = 'My secret battle';
      const count = vi.fn();
      window.goatcounter = { count };
      countAiEvent(event);
      expect(count.mock.calls).toEqual([[{ path: event, title: event, event: true }]]);
    },
  );

  it('counts nothing off the production host', () => {
    onHost('localhost');
    const count = vi.fn();
    window.goatcounter = { count };
    countAiEvent('ai/kept/names');
    expect(count).not.toHaveBeenCalled();
  });

  it('a count that throws does not reach the action that asked for it', () => {
    onHost('game-of-life-studio.com');
    const count = vi.fn(() => {
      throw new Error('blocked');
    });
    window.goatcounter = { count };
    expect(() => countAiEvent('ai/use/names')).not.toThrow();
    expect(count).toHaveBeenCalledTimes(1);
  });

  it('does nothing before count.js has loaded', () => {
    onHost('game-of-life-studio.com');
    expect(() => countAiEvent('ai/use/names')).not.toThrow();
  });
});
