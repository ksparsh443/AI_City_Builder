import type { CityState } from './state/CityState';

/**
 * Leaderboard (Phase 21).
 *
 * The old board was three hard-coded names and a rank that never moved. The
 * rivals are still synthetic — there is no server — but they are now generated
 * from a fixed seed and grow on their own curve, so the player's rank actually
 * changes as the city does, across every category the brief asked for.
 */

export type LeaderboardCategory =
    | 'wealth' | 'population' | 'research' | 'adoption'
    | 'value' | 'efficiency' | 'agi' | 'productivity';

export const CATEGORIES: { id: LeaderboardCategory; label: string; format: (n: number) => string }[] = [
    { id: 'wealth',       label: 'WEALTH',           format: n => '$' + compact(n) },
    { id: 'population',   label: 'POPULATION',       format: n => compact(n) },
    { id: 'research',     label: 'RESEARCH',         format: n => compact(n) },
    { id: 'adoption',     label: 'AI ADOPTION',      format: n => Math.round(n * 100) + '%' },
    { id: 'value',        label: 'CITY VALUE',       format: n => '$' + compact(n) },
    { id: 'efficiency',   label: 'ENERGY EFFICIENCY', format: n => Math.round(n * 100) + '%' },
    { id: 'agi',          label: 'FASTEST AGI',      format: n => n > 0 ? fmtTime(n) : '—' },
    { id: 'productivity', label: 'PRODUCTIVITY',     format: n => compact(n) + '/s' },
];

function compact(n: number): string {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return Math.floor(n).toString();
}

function fmtTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

interface Rival {
    name: string;
    /** Per-category growth rate, multiplied by elapsed run time. */
    rate: Record<LeaderboardCategory, number>;
    base: Record<LeaderboardCategory, number>;
}

/** Deterministic pseudo-random so rivals are the same every session. */
function seeded(seed: number): () => number {
    let s = seed;
    return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}

const RIVAL_NAMES = [
    'NeuroLink_CEO', 'CyberArchitect', 'AI_Visionary', 'SynthCapital',
    'TuringWorks', 'DeepHarbour', 'VectorPrime', 'OmniCortex', 'HelioMind',
];

const RIVALS: Rival[] = RIVAL_NAMES.map((name, i) => {
    const rnd = seeded(1000 + i * 77);
    const scale = 0.45 + rnd() * 1.5;
    const mk = (a: number) => a * scale * (0.6 + rnd() * 0.9);
    return {
        name,
        base: {
            wealth: mk(120000), population: mk(35000), research: mk(900),
            adoption: Math.min(0.9, mk(0.25)), value: mk(400000),
            efficiency: Math.min(0.95, 0.4 + rnd() * 0.5), agi: 0,
            productivity: mk(4000),
        },
        rate: {
            wealth: mk(180), population: mk(22), research: mk(1.4),
            adoption: 0, value: mk(360), efficiency: 0,
            agi: 0, productivity: mk(3),
        },
    };
});

export interface LeaderboardRow {
    name: string;
    value: number;
    isPlayer: boolean;
}

function playerValue(s: CityState, cat: LeaderboardCategory): number {
    switch (cat) {
        case 'wealth':       return s.revenue;
        case 'population':   return s.population;
        case 'research':     return s.research;
        case 'adoption':     return s.aiAdoption;
        case 'value':        return s.cityValue;
        case 'efficiency':   return s.energyProduction > 0
            ? Math.max(0, 1 - Math.max(0, s.gridLoad - 0.3)) : 0;
        case 'agi':          return s.agiTime ?? 0;
        case 'productivity': return s.totalTokensProduced;
    }
}

export function leaderboard(s: CityState, cat: LeaderboardCategory): LeaderboardRow[] {
    const rows: LeaderboardRow[] = RIVALS.map(r => ({
        name: r.name,
        value: r.base[cat] + r.rate[cat] * s.elapsed,
        isPlayer: false,
    }));

    // "Fastest AGI" is the one board where lower is better, and where rivals
    // only appear once the player has actually finished a run.
    if (cat === 'agi') {
        const mine = playerValue(s, cat);
        if (mine <= 0) {
            return [{ name: 'YOU', value: 0, isPlayer: true }];
        }
        rows.forEach((r, i) => { r.value = 2400 + i * 900; });
        rows.push({ name: 'YOU', value: mine, isPlayer: true });
        return rows.sort((a, b) => a.value - b.value).slice(0, 8);
    }

    rows.push({ name: 'YOU', value: playerValue(s, cat), isPlayer: true });
    return rows.sort((a, b) => b.value - a.value).slice(0, 8);
}

export function playerRank(s: CityState, cat: LeaderboardCategory): number {
    const full: LeaderboardRow[] = RIVALS.map(r => ({
        name: r.name, value: r.base[cat] + r.rate[cat] * s.elapsed, isPlayer: false,
    }));
    full.push({ name: 'YOU', value: playerValue(s, cat), isPlayer: true });
    const sorted = cat === 'agi'
        ? full.sort((a, b) => (a.value || Infinity) - (b.value || Infinity))
        : full.sort((a, b) => b.value - a.value);
    return sorted.findIndex(r => r.isPlayer) + 1;
}
