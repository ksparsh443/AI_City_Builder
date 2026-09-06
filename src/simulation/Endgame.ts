import type { CityState } from './state/CityState';
import { createInitialState, replaceState } from './state/CityState';

/**
 * Endgame (Phase 19).
 *
 * The AGI Core is the one structure the whole run points at. Its requirements
 * are deliberately spread across every system in the game, so no single
 * strategy can shortcut it: you need population, compute, data, research,
 * agents, generation and capital simultaneously.
 *
 * Values are first-pass and meant to be tuned by playtesting.
 */

export interface AGIRequirement {
    id: string;
    label: string;
    target: number;
    current: (s: CityState) => number;
    format: (n: number) => string;
}

const compact = (n: number) => {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return Math.floor(n).toString();
};

export const AGI_REQUIREMENTS: AGIRequirement[] = [
    { id: 'pop',      label: 'Population',        target: 1_000_000, current: s => s.population,       format: compact },
    { id: 'compute',  label: 'Compute surplus',   target: 10_000_000, current: s => Math.max(0, s.compute), format: compact },
    { id: 'data',     label: 'Data surplus',      target: 25_000_000, current: s => Math.max(0, s.data),    format: compact },
    { id: 'research', label: 'Research banked',   target: 60_000,    current: s => s.research,          format: compact },
    { id: 'agents',   label: 'AI agents deployed', target: 1_000,    current: s => s.agentsDeployed,    format: compact },
    { id: 'energy',   label: 'Generation (MW)',   target: 10_000,    current: s => s.energyProduction,  format: compact },
    { id: 'value',    label: 'City value ($)',    target: 1_000_000_000, current: s => s.cityValue,     format: compact },
    { id: 'tech',     label: 'AGI Architecture',  target: 1,
      current: s => (s.unlockedTech.includes('agi') ? 1 : 0), format: n => (n ? 'RESEARCHED' : 'LOCKED') },
];

/** 0..1 across every requirement, so partial progress is visible throughout. */
export function agiProgress(s: CityState): number {
    let total = 0;
    for (const r of AGI_REQUIREMENTS) {
        total += Math.min(1, r.current(s) / r.target);
    }
    return total / AGI_REQUIREMENTS.length;
}

export function unmetRequirements(s: CityState): AGIRequirement[] {
    return AGI_REQUIREMENTS.filter(r => r.current(s) < r.target);
}

export function endgameSystem(s: CityState) {
    s.agiProgress = agiProgress(s);
    if (s.agiAchieved) return;
    if (unmetRequirements(s).length > 0) return;

    s.agiAchieved = true;
    s.agiTime = s.elapsed;
    const ui = (window as any).__GAME_UI__;
    ui?.playSFX?.('success');
    ui?.showNotification?.('AGI ACHIEVED — THE CITY IS AWAKE');
    ui?.logFeed?.('<span style="color:#fff; font-weight:bold;">AGI ACHIEVED. NEW GAME+ AVAILABLE.</span>');
    (window as any).__AGI_PANEL__?.showVictory?.();
}

/**
 * Start a New Game+.
 *
 * The city is rebuilt from scratch, but the run counter carries over and grants
 * a compounding head start, so a second run is a genuinely different pace
 * rather than the same opening again.
 */
export function startNewGamePlus(s: CityState) {
    const runs = s.newGamePlus + 1;
    const fresh = createInitialState(runs);
    fresh.revenue = 25000 * Math.pow(1.8, runs);
    fresh.researchPoints = 500 * runs;
    fresh.archetype = s.archetype;
    replaceState(fresh);
    (window as any).__GAME_UI__?.showNotification?.(`NEW GAME+ ${runs} — HEAD START GRANTED`);
}
