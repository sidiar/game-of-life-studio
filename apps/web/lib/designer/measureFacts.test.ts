import { FACT_RUN_PROTOCOL, FACT_RUN_RIVAL } from '@gol/designer';
import { createShadowedOrganism, createSurroundedConway } from '@gol/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { loadFactTools } from './factTools';
import { FACT_SLICE_GENERATIONS, measureInSlices, yieldToBrowser } from './measureFacts';

// The real fact runner: seconds of work under coverage on a busy machine, against a default of 5 s.
vi.setConfig({ testTimeout: 30_000 });

const measurementOf = async (organism = createShadowedOrganism()) =>
  (await loadFactTools()).createFactMeasurement({
    organism,
    protocol: FACT_RUN_PROTOCOL,
    rival: FACT_RUN_RIVAL,
  });
const RUN = FACT_RUN_PROTOCOL.generations * FACT_RUN_PROTOCOL.seeds.length;

describe('measureInSlices', () => {
  it.each([
    ['alone', createShadowedOrganism, RUN],
    ['with the rival run', createSurroundedConway, 2 * RUN],
  ])('measures %s what an uninterrupted run does', async (_label, create, generations) => {
    const whole = await measurementOf(create());
    whole.advance(Infinity);
    const yields = vi.fn(async () => {});
    const { signal } = new AbortController();
    expect(await measureInSlices(await measurementOf(create()), signal, yields)).toEqual(
      whole.facts(),
    );
    expect(yields).toHaveBeenCalledTimes(Math.ceil(generations / FACT_SLICE_GENERATIONS) - 1);
  });

  it('stops between two slices when aborted', async () => {
    const measurement = await measurementOf();
    const advance = vi.spyOn(measurement, 'advance');
    const controller = new AbortController();
    const facts = await measureInSlices(measurement, controller.signal, async () => {
      if (advance.mock.calls.length === 2) controller.abort();
    });
    expect(facts).toBeNull();
    expect(advance).toHaveBeenCalledTimes(2);
  });
});

describe('yieldToBrowser', () => {
  it('lets other tasks run, where a microtask would not', async () => {
    let ran = false;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      ran = true;
      port1.close();
    };
    port2.postMessage(null);
    await Promise.resolve();
    expect(ran).toBe(false);
    await yieldToBrowser();
    expect(ran).toBe(true);
  });
});
