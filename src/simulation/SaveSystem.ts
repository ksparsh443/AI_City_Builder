import { cityState, createInitialState, replaceState, type CityState } from './state/CityState';

/**
 * Persistence (Phase 22).
 *
 * The audit found the game had none: every refresh wiped the run. This stores
 * the whole simulation under a single versioned key, autosaves on a timer and
 * on unload, and refuses to load a save from a different schema version rather
 * than half-restoring one.
 *
 * Only what cannot be regenerated is stored. The procedural city, the roads,
 * the traffic and the crowds are deterministic scenery rebuilt at boot, so
 * saving them would bloat the file for nothing.
 */

const SAVE_KEY = 'aicity.save.v1';
const SCHEMA_VERSION = 1;

/** Seconds between automatic saves. */
const AUTOSAVE_INTERVAL = 20;

export interface SavedBuilding {
    type: number;
    x: number;
    z: number;
    scaleY: number;
    level: number;
    age: number;
    online: number;
    /** False for the procedural city, which is rebuilt rather than restored. */
    playerBuilt: boolean;
}

export interface SavedParcel {
    id: string;
    owner: string | null;
    hasBuilding: boolean;
}

export interface SavedPlayer {
    name: string;
    color: number;
    accessory: number;
    suitIndex: number;
}

export interface SaveFile {
    version: number;
    /** ISO-8601 UTC, from Date.toISOString(). */
    savedAt: string;
    state: CityState;
    buildings: SavedBuilding[];
    parcels: SavedParcel[];
    player: SavedPlayer;
}

/** Everything the engine must hand over for a save to be complete. */
export interface SaveSource {
    collectBuildings: () => SavedBuilding[];
    collectParcels: () => SavedParcel[];
    collectPlayer: () => SavedPlayer;
}

/** Everything the engine must be able to do to restore one. */
export interface RestoreTarget {
    clearBuildings: () => void;
    restoreBuilding: (b: SavedBuilding) => void;
    restoreParcels: (p: SavedParcel[]) => void;
    restorePlayer: (p: SavedPlayer) => void;
}

let autosaveTimer = AUTOSAVE_INTERVAL;

function storage(): Storage | null {
    // Private browsing and blocked-cookie modes throw on access, not on use.
    try { return window.localStorage; } catch { return null; }
}

export function hasSave(): boolean {
    const store = storage();
    if (!store) return false;
    try { return store.getItem(SAVE_KEY) !== null; } catch { return false; }
}

export function saveGame(source: SaveSource, quiet = false): boolean {
    const store = storage();
    if (!store) return false;

    const file: SaveFile = {
        version: SCHEMA_VERSION,
        savedAt: new Date().toISOString(),
        // Deep-copied so a later tick cannot mutate what we are about to write.
        state: JSON.parse(JSON.stringify(cityState)),
        buildings: source.collectBuildings(),
        parcels: source.collectParcels(),
        player: source.collectPlayer(),
    };

    try {
        store.setItem(SAVE_KEY, JSON.stringify(file));
        if (!quiet) (window as any).__GAME_UI__?.showNotification?.('CITY SAVED');
        return true;
    } catch (err) {
        // Quota exceeded is the realistic failure here, and it must be loud:
        // silently failing to save is exactly the bug this file exists to fix.
        (window as any).__GAME_UI__?.showNotification?.('SAVE FAILED — STORAGE FULL', true);
        console.error('[SaveSystem] save failed', err);
        return false;
    }
}

export function readSave(): SaveFile | null {
    const store = storage();
    if (!store) return null;
    let raw: string | null = null;
    try { raw = store.getItem(SAVE_KEY); } catch { return null; }
    if (!raw) return null;

    try {
        const file = JSON.parse(raw) as SaveFile;
        if (file.version !== SCHEMA_VERSION) {
            console.warn(`[SaveSystem] ignoring save from schema v${file.version}`);
            return null;
        }
        if (!file.state || !Array.isArray(file.buildings)) return null;
        return file;
    } catch (err) {
        console.error('[SaveSystem] corrupt save discarded', err);
        return null;
    }
}

/**
 * Restore a run. Returns false when there is nothing valid to load, leaving the
 * current game untouched.
 */
export function loadGame(target: RestoreTarget): boolean {
    const file = readSave();
    if (!file) return false;

    // Merge onto a fresh state so a save written before a field existed still
    // loads, with the missing field taking its default rather than undefined.
    const merged = { ...createInitialState(file.state.newGamePlus ?? 0), ...file.state };
    replaceState(merged);

    target.clearBuildings();
    let restored = 0;
    for (const b of file.buildings) {
        if (!b.playerBuilt) continue;
        target.restoreBuilding(b);
        restored++;
    }
    target.restoreParcels(file.parcels ?? []);
    target.restorePlayer(file.player);

    (window as any).__GAME_UI__?.showNotification?.('CITY RESTORED');
    (window as any).__GAME_UI__?.logFeed?.(
        `<span style="color:#2ecc71;">SAVE LOADED — ${restored} structures restored.</span>`);
    return true;
}

export function deleteSave() {
    const store = storage();
    if (!store) return;
    try { store.removeItem(SAVE_KEY); } catch { /* nothing we can do */ }
}

/** Call each frame. Saves on a timer without blocking the loop. */
export function autosaveTick(source: SaveSource, dt: number) {
    autosaveTimer -= dt;
    if (autosaveTimer > 0) return;
    autosaveTimer = AUTOSAVE_INTERVAL;
    saveGame(source, true);
}

/** Human-readable summary of the stored save, for the load button. */
export function saveDescription(): string | null {
    const file = readSave();
    if (!file) return null;
    const ageMs = Date.now() - new Date(file.savedAt).getTime();
    const mins = Math.floor(ageMs / 60000);
    const when = mins < 1 ? 'just now'
        : mins < 60 ? `${mins}m ago`
        : `${Math.floor(mins / 60)}h ago`;
    return `${Math.floor(file.state.population).toLocaleString()} pop · $${Math.floor(file.state.revenue).toLocaleString()} · ${when}`;
}
