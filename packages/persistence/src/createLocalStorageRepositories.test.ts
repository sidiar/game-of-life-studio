import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleSchema, DEFAULT_SETTINGS, OrganismSchema } from '@gol/domain';
import { createLocalStorageRepositories } from './createLocalStorageRepositories';
import { LocalStorageBattleRepository } from './localStorageBattleRepository';
import { LocalStorageOrganismRepository } from './localStorageOrganismRepository';
import { LocalStorageSettingsRepository } from './localStorageSettingsRepository';
import { LocalStorageWorkspaceMetaRepository } from './localStorageWorkspaceMetaRepository';
import { STORAGE_KEYS } from './localStorageAccess';
import type { WorkspaceSnapshot } from './repositories';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const BATTLE_ID = '123e4567-e89b-12d3-a456-426614174000';

function battle() {
  return BattleSchema.parse({
    id: BATTLE_ID,
    name: 'Test Battle',
    organismIds: ['conways-classic'],
    gridSize: { cols: 50, rows: 30 },
    gridState: Array.from({ length: 30 }, (_, row) =>
      Array.from({ length: 50 }, (_, col) => (row === 0 && col === 0 ? 1 : 0)),
    ),
    createdAt: '2026-08-03T10:00:00.000Z',
    updatedAt: '2026-08-03T11:00:00.000Z',
  });
}

function organism() {
  return OrganismSchema.parse({
    schemaVersion: 1,
    id: 'conways-classic',
    name: "Conway's Classic",
    colorToken: 'cyan',
    dominance: 50,
    agingEnabled: false,
    survivalRules: [
      {
        id: 'rule-1',
        contentHash: 'hash-1',
        conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
        payload: { summary: 'Born with exactly 3 neighbours', action: 'born' },
      },
    ],
  });
}

describe('createLocalStorageRepositories', () => {
  it('assembles the four localStorage repositories', () => {
    const repos = createLocalStorageRepositories();

    expect(repos.battles).toBeInstanceOf(LocalStorageBattleRepository);
    expect(repos.organisms).toBeInstanceOf(LocalStorageOrganismRepository);
    expect(repos.settings).toBeInstanceOf(LocalStorageSettingsRepository);
    expect(repos.workspaceMeta).toBeInstanceOf(LocalStorageWorkspaceMetaRepository);
  });
});

describe('clearAll (AC5)', () => {
  it('clears the workspace description too, keeping settings and the stamp (Story 7.2)', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());
    await repos.settings.save({ ...DEFAULT_SETTINGS, theme: 'biotech-terminal' });
    await repos.workspaceMeta.save({ description: 'Lab notes.' });

    await repos.clearAll();

    expect(localStorage.getItem(STORAGE_KEYS.workspace)).toBeNull();
    expect(await repos.workspaceMeta.load()).toEqual({});
    expect(localStorage.getItem(STORAGE_KEYS.settings)).not.toBeNull();
    expect(await repos.isFreshWorkspace()).toBe(false);
  });

  it('removes battles and organisms', async () => {
    const repos = createLocalStorageRepositories();
    await repos.battles.save(battle());
    await repos.organisms.save(organism());

    await repos.clearAll();

    expect(await repos.battles.list()).toEqual([]);
    expect(await repos.organisms.list()).toEqual([]);
  });

  it('cannot touch gol:settings — the import path reuses it, so this is what protects the theme', async () => {
    const repos = createLocalStorageRepositories();
    await repos.settings.save({ ...DEFAULT_SETTINGS, theme: 'biotech-terminal' });
    await repos.battles.save(battle());
    const settingsBefore = localStorage.getItem(STORAGE_KEYS.settings);

    await repos.clearAll();

    expect(localStorage.getItem(STORAGE_KEYS.settings)).toBe(settingsBefore);
    expect((await repos.settings.load()).theme).toBe('biotech-terminal');
  });

  it('leaves the gol:schema stamp in place — Clear All does not change the store format', async () => {
    const repos = createLocalStorageRepositories();
    await repos.battles.save(battle());

    await repos.clearAll();

    expect(localStorage.getItem(STORAGE_KEYS.schema)).not.toBeNull();
  });

  it('is a no-op on an already-empty store', async () => {
    const repos = createLocalStorageRepositories();

    await expect(repos.clearAll()).resolves.toBeUndefined();
  });

  it('does not re-seed — DEFAULT_WORKSPACE seeding is Story 1.5, invoked by the caller', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());

    await repos.clearAll();

    expect(await repos.organisms.list()).toEqual([]);
  });
});

describe('storageUsage (AR-14, Story 5.2)', () => {
  it('grows after battles.save() and shrinks after clearAll(), but not to zero', async () => {
    const repos = createLocalStorageRepositories();
    // A cleared store holds no gol:* key at all — not even the stamp, which only the first data
    // write lays down — so the baseline is exactly 0, not "small".
    const empty = (await repos.storageUsage()).bytes;
    expect(empty).toBe(0);

    await repos.settings.save({ ...DEFAULT_SETTINGS, theme: 'biotech-terminal' });
    await repos.battles.save(battle());
    const afterSave = (await repos.storageUsage()).bytes;
    expect(afterSave).toBeGreaterThan(empty);

    await repos.clearAll();
    const afterClear = (await repos.storageUsage()).bytes;
    // clearAll() removes battles/organisms but the gol:schema stamp and gol:settings remain
    // (AC5 / Decision F) — the same two-key survival the clearAll (AC5) describe block above
    // already pins, now visible through the meter.
    expect(afterClear).toBeLessThan(afterSave);
    expect(afterClear).toBeGreaterThan(0);
    expect(localStorage.getItem(STORAGE_KEYS.settings)).not.toBeNull();
  });
});

describe('isFreshWorkspace (Story 1.5 AC1)', () => {
  it('is true with no gol:schema record', async () => {
    const repos = createLocalStorageRepositories();

    expect(await repos.isFreshWorkspace()).toBe(true);
  });

  it('is false once the workspace has been stamped by a data write', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());

    expect(await repos.isFreshWorkspace()).toBe(false);
  });

  it('stays false after clearAll — the stamp survives Clear All by design (Story 5.10 re-seeds)', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());
    await repos.clearAll();

    expect(await repos.isFreshWorkspace()).toBe(false);
  });
});

describe('snapshotWorkspace / restoreWorkspace (Story 5.8 owner ruling)', () => {
  const DATA_KEYS = [
    STORAGE_KEYS.battles,
    STORAGE_KEYS.organisms,
    STORAGE_KEYS.workspace,
    STORAGE_KEYS.schema,
  ] as const;
  const raw = () => DATA_KEYS.map((key) => localStorage.getItem(key));

  it('puts every data key back byte for byte — absent stays absent — and never touches settings or the visitor token', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());
    localStorage.setItem(STORAGE_KEYS.organisms, '{"x": {"not": "an organism"}}');
    const before = raw();
    expect(before[0]).toBeNull();
    const snapshot = await repos.snapshotWorkspace();

    await repos.battles.save(battle());
    await repos.settings.save({ ...DEFAULT_SETTINGS, theme: 'biotech-terminal' });
    const settings = localStorage.getItem(STORAGE_KEYS.settings);
    localStorage.setItem(STORAGE_KEYS.visitor, '"minted-after-the-snapshot"');
    await repos.restoreWorkspace(snapshot);

    expect(raw()).toEqual(before);
    expect(localStorage.getItem(STORAGE_KEYS.settings)).toBe(settings);
    expect(localStorage.getItem(STORAGE_KEYS.visitor)).toBe('"minted-after-the-snapshot"');
  });

  it('restores a fresh store as fresh: the stamp a later write laid down is removed', async () => {
    const repos = createLocalStorageRepositories();
    const snapshot = await repos.snapshotWorkspace();
    await repos.battles.save(battle());

    await repos.restoreWorkspace(snapshot);

    expect(raw()).toEqual([null, null, null, null]);
    expect(await repos.isFreshWorkspace()).toBe(true);
  });

  // The brand is compile-time only and the fake shares it, so a foreign snapshot typechecks in;
  // the guard has to fire BEFORE the remove phase or the mix-up destroys all three keys.
  it('rejects a snapshot this store did not capture, before removing anything', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());
    const before = raw();
    const foreign = { battles: new Map(), organisms: new Map(), stamped: true };

    await expect(
      repos.restoreWorkspace(foreign as unknown as WorkspaceSnapshot),
    ).rejects.toBeInstanceOf(TypeError);

    expect(raw()).toEqual(before);
  });

  it('removes the stamp first, so no partial-removal shape is ever stamped-but-empty', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());
    const snapshot = await repos.snapshotWorkspace();
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem');

    await repos.restoreWorkspace(snapshot);

    expect(removeSpy.mock.calls.map(([key]) => key)).toEqual([
      STORAGE_KEYS.schema,
      STORAGE_KEYS.workspace,
      STORAGE_KEYS.battles,
      STORAGE_KEYS.organisms,
    ]);
  });

  // Story 7.2: the workspace description is data, so a failed import's rollback restores it
  // byte-identical — present or absent.
  it('restores gol:workspace byte for byte, and an absent one as absent', async () => {
    const repos = createLocalStorageRepositories();
    await repos.organisms.save(organism());
    await repos.workspaceMeta.save({ description: 'Before the import.' });
    const withMeta = await repos.snapshotWorkspace();
    const before = localStorage.getItem(STORAGE_KEYS.workspace);

    await repos.workspaceMeta.save({ description: 'Imported.' });
    await repos.restoreWorkspace(withMeta);
    expect(localStorage.getItem(STORAGE_KEYS.workspace)).toBe(before);

    localStorage.removeItem(STORAGE_KEYS.workspace);
    const withoutMeta = await repos.snapshotWorkspace();
    await repos.workspaceMeta.save({ description: 'Imported.' });
    await repos.restoreWorkspace(withoutMeta);
    expect(localStorage.getItem(STORAGE_KEYS.workspace)).toBeNull();
  });
});

describe('discardUnreadableStamp (Story 5.11 — the seam wiring)', () => {
  it('removes an unusable stamp through the aggregate, and resolves on a healthy one', async () => {
    const repos = createLocalStorageRepositories();
    localStorage.setItem(STORAGE_KEYS.schema, '{not json');
    await repos.discardUnreadableStamp();
    expect(localStorage.getItem(STORAGE_KEYS.schema)).toBeNull();

    await repos.battles.save(battle());
    const stamp = localStorage.getItem(STORAGE_KEYS.schema);
    await expect(repos.discardUnreadableStamp()).resolves.toBeUndefined();
    expect(localStorage.getItem(STORAGE_KEYS.schema)).toBe(stamp);
  });
});
