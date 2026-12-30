import type { FactMeasurement, MeasuredFacts } from '@gol/simulation';

/** RFC-009 Decision 6: "about 25 generations per task". */
export const FACT_SLICE_GENERATIONS = 25;

/**
 * Lets the browser handle input and paint, and resolves in a task of its own.
 *
 * ⚠️ Not a microtask, which yields to nothing, and not `setTimeout`: a background tab clamps timers to
 * one a second, and a run of 48 slices would then outlast the 15 s a request has (RFC-009 Decision 5).
 */
export function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      // An open port keeps the channel alive.
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** Drives a measurement to its end on the main thread, in slices. `null` when aborted between two. */
export async function measureInSlices(
  measurement: FactMeasurement,
  signal: AbortSignal,
  yieldBetween: () => Promise<void> = yieldToBrowser,
): Promise<MeasuredFacts | null> {
  while (!measurement.advance(FACT_SLICE_GENERATIONS).done) {
    await yieldBetween();
    if (signal.aborted) return null;
  }
  return measurement.facts();
}
