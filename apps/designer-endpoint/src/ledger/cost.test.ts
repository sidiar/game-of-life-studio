import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { actualMicroUsd, worstCaseMicroUsd, type PriceTable } from './cost';

const PRICES: PriceTable = {
  inputPerMTok: 2_000_000,
  outputPerMTok: 10_000_000,
  cacheReadPerMTok: 200_000,
  cacheWritePerMTok: 2_500_000,
};

describe('worstCaseMicroUsd', () => {
  it('prices every input byte at the dearer of plain input and a cache write', () => {
    // 16,384 bytes at 2.5 USD/MTok (the cache write) + 2,048 tokens at 10 USD/MTok.
    expect(worstCaseMicroUsd({ inputBytes: 16_384, maxOutputTokens: 2048, prices: PRICES })).toBe(
      40_960 + 20_480,
    );
    const cheaperWrite = { ...PRICES, cacheWritePerMTok: 1_000_000 };
    expect(worstCaseMicroUsd({ inputBytes: 1000, maxOutputTokens: 0, prices: cheaperWrite })).toBe(
      2000,
    );
  });

  it('rounds each part up, never down', () => {
    // 1 byte at 2.5 USD/MTok is 2.5 micro-USD, 1 token at 0.2 USD/MTok is 0.2 micro-USD.
    const prices = { ...PRICES, outputPerMTok: 200_000 };
    expect(worstCaseMicroUsd({ inputBytes: 1, maxOutputTokens: 1, prices })).toBe(3 + 1);
    expect(worstCaseMicroUsd({ inputBytes: 0, maxOutputTokens: 0, prices })).toBe(0);
  });

  it('is never below the exact value, nor more than one micro-USD above it per part', () => {
    const price = fc.integer({ min: 0, max: 100_000_000 });
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 100_000 }),
        price,
        price,
        price,
        (inputBytes, maxOutputTokens, input, output, write) => {
          const prices = {
            ...PRICES,
            inputPerMTok: input,
            outputPerMTok: output,
            cacheWritePerMTok: write,
          };
          const exact = (inputBytes * Math.max(input, write) + maxOutputTokens * output) / 1e6;
          const bound = worstCaseMicroUsd({ inputBytes, maxOutputTokens, prices });
          expect(Number.isInteger(bound)).toBe(true);
          expect(bound).toBeGreaterThanOrEqual(exact);
          expect(bound).toBeLessThan(exact + 2);
        },
      ),
    );
  });
});

describe('actualMicroUsd', () => {
  it('prices each of the four counts at its own rate, cache writes as cache writes', () => {
    const usage = {
      inputTokens: 1000,
      outputTokens: 100,
      cacheReadTokens: 10_000,
      cacheWriteTokens: 2000,
    };
    expect(actualMicroUsd(usage, PRICES)).toBe(2000 + 1000 + 2000 + 5000);
  });

  it('rounds each count up on its own', () => {
    const one = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 1 };
    // 2 + 10 + 0.2→1 + 2.5→3
    expect(actualMicroUsd(one, PRICES)).toBe(2 + 10 + 1 + 3);
  });

  it('never prices a call below its exact cost', () => {
    const count = fc.integer({ min: 0, max: 1_000_000 });
    fc.assert(
      fc.property(count, count, count, count, (i, o, r, w) => {
        const usage = { inputTokens: i, outputTokens: o, cacheReadTokens: r, cacheWriteTokens: w };
        const exact = (i * 2_000_000 + o * 10_000_000 + r * 200_000 + w * 2_500_000) / 1e6;
        expect(actualMicroUsd(usage, PRICES)).toBeGreaterThanOrEqual(exact);
      }),
    );
  });

  it('stays within the worst case when the input bytes bound the tokens', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 0, max: 8192 }),
        fc.nat(),
        fc.nat(),
        (inputBytes, maxOutputTokens, a, b) => {
          // Any split of at most `inputBytes` tokens into plain, cache-read and cache-write input.
          const plain = a % (inputBytes + 1);
          const write = b % (inputBytes - plain + 1);
          const read = inputBytes - plain - write;
          const usage = {
            inputTokens: plain,
            outputTokens: maxOutputTokens,
            cacheReadTokens: read,
            cacheWriteTokens: write,
          };
          // Up to 3 micro-USD of rounding: the actual rounds four parts, the bound two.
          expect(actualMicroUsd(usage, PRICES)).toBeLessThanOrEqual(
            worstCaseMicroUsd({ inputBytes, maxOutputTokens, prices: PRICES }) + 3,
          );
        },
      ),
    );
  });
});
