import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from './localStorageAccess';
import { createLocalStorageVisitorTokenStore, isVisitorToken } from './visitorTokenStore';

const FIRST = '3f2b8c1e-9d4a-4b6f-8a7c-1e2d3c4b5a69';
const SECOND = '7a1c5e90-2b3d-4f8e-9c6b-0d1e2f3a4b5c';

function storeMinting(...tokens: string[]) {
  const mint = vi.fn(() => {
    const token = tokens.shift();
    if (token === undefined) throw new Error('minted more tokens than the test expects');
    return token;
  });
  return { mint, store: createLocalStorageVisitorTokenStore({ mint }) };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('createLocalStorageVisitorTokenStore (Decision L.4, Story 8.6)', () => {
  it('mints and stores nothing at construction', () => {
    const { mint } = storeMinting(FIRST);
    expect(mint).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('mints on first use, stores the token as JSON and keeps returning it', async () => {
    const { mint, store } = storeMinting(FIRST);
    expect(await Promise.all([store.getOrCreate(), store.getOrCreate()])).toEqual([FIRST, FIRST]);
    expect(await store.getOrCreate()).toBe(FIRST);
    expect(mint).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(STORAGE_KEYS.visitor)).toBe(JSON.stringify(FIRST));
  });

  it('returns the token an earlier page stored', async () => {
    localStorage.setItem(STORAGE_KEYS.visitor, JSON.stringify(SECOND));
    const { mint, store } = storeMinting();
    expect(await store.getOrCreate()).toBe(SECOND);
    expect(mint).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', '{not json'],
    ['a UUID that is not a v4', JSON.stringify('00000000-0000-1000-8000-000000000000')],
    ['not a string', '{"token":1}'],
  ])('replaces a stored value that is %s', async (_label, raw) => {
    localStorage.setItem(STORAGE_KEYS.visitor, raw);
    const { store } = storeMinting(FIRST);
    expect(await store.getOrCreate()).toBe(FIRST);
    expect(localStorage.getItem(STORAGE_KEYS.visitor)).toBe(JSON.stringify(FIRST));
  });

  // A stamp here would make `isFreshWorkspace()` false, and the default workspace would never seed.
  it('never stamps gol:schema', async () => {
    await storeMinting(FIRST).store.getOrCreate();
    expect(localStorage.getItem(STORAGE_KEYS.schema)).toBeNull();
  });

  it.each([
    ['newer-format', '{"formatVersion":9999}'],
    ['corrupt', '{not json'],
  ])('stores a token over a %s workspace, and leaves its stamp alone', async (_label, stamp) => {
    localStorage.setItem(STORAGE_KEYS.schema, stamp);
    await storeMinting(FIRST).store.getOrCreate();
    expect(localStorage.getItem(STORAGE_KEYS.visitor)).toBe(JSON.stringify(FIRST));
    expect(localStorage.getItem(STORAGE_KEYS.schema)).toBe(stamp);
  });

  it('keeps one token in memory when the write fails', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const { mint, store } = storeMinting(FIRST);
    expect(await store.getOrCreate()).toBe(FIRST);
    expect(await store.getOrCreate()).toBe(FIRST);
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it('keeps one token in memory when the read is refused, and does not write over the store', async () => {
    localStorage.setItem(STORAGE_KEYS.visitor, JSON.stringify(SECOND));
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    const { store } = storeMinting(FIRST);
    expect(await store.getOrCreate()).toBe(FIRST);
    expect(await store.getOrCreate()).toBe(FIRST);
    read.mockRestore();
    expect(localStorage.getItem(STORAGE_KEYS.visitor)).toBe(JSON.stringify(SECOND));
  });
});

describe('isVisitorToken', () => {
  it.each([undefined, null, 1, '', ` ${FIRST}`, `${FIRST}\n`, FIRST.replace('-4', '-7')])(
    'refuses %j',
    (value) => expect(isVisitorToken(value)).toBe(false),
  );

  it.each([FIRST, FIRST.toUpperCase()])('accepts %s', (value) =>
    expect(isVisitorToken(value)).toBe(true),
  );
});
