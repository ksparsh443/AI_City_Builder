import type { CityState } from './state/CityState';

/**
 * The power grid (Phase 5).
 *
 * The HUD used to show a hard-coded "Power Grid Load: 45%". This turns that
 * number into the constraint the whole city runs against: generation is built,
 * consumption is the sum of what every building and home draws, and the ratio
 * between them scales production across the entire economy.
 *
 * Load bands:
 *   <  0.85  headroom, everything at full output
 *   0.85-1.0 strained, output tapers off
 *   >  1.0   overloaded, output falls hard and blackouts become likely
 */

/** Load below which nothing is penalised. */
const SAFE_LOAD = 0.85;

/** MW drawn per resident for homes, lighting, transit and services. */
const MW_PER_CAPITA = 0.0022;

/** Seconds a blackout lasts once triggered. */
const BLACKOUT_DURATION = 12;

export interface EnergyInputs {
    /** MW from all generating buildings, before the solar day/night curve. */
    generation: number;
    /** MW from generation that only runs in daylight. */
    solarGeneration: number;
    /** MW of that generation which is renewable. */
    renewableGeneration: number;
    /** MW drawn by all consuming buildings. */
    buildingDraw: number;
    /** MW drawn by deployed AI agents. */
    agentDraw: number;
    /** 0..1 sun strength, from the renderer's day/night cycle. */
    daylight: number;
}

export function energySystem(state: CityState, inputs: EnergyInputs, dt: number) {
    // Solar only delivers while the sun is up, which is what makes a
    // solar-only city fail at night and forces a storage or baseload answer.
    const solarActual = inputs.solarGeneration * Math.max(0, inputs.daylight);
    const baseload = inputs.generation - inputs.solarGeneration;

    state.energyProduction = (baseload + solarActual) * state.eventEnergyMult;
    state.energyConsumption =
        inputs.buildingDraw + inputs.agentDraw + state.population * MW_PER_CAPITA;

    state.renewableShare = state.energyProduction > 0
        ? Math.min(1, (inputs.renewableGeneration - inputs.solarGeneration + solarActual)
            / state.energyProduction)
        : 0;

    state.gridLoad = state.energyProduction > 0
        ? state.energyConsumption / state.energyProduction
        : (state.energyConsumption > 0 ? 99 : 0);

    // ── Blackouts ────────────────────────────────────────────────────
    if (state.blackoutTimer > 0) {
        state.blackoutTimer -= dt;
        state.blackout = state.blackoutTimer > 0;
        if (!state.blackout) {
            (window as any).__GAME_UI__?.logFeed?.(
                '<span style="color:#2ecc71;">POWER RESTORED.</span>');
        }
    } else if (state.gridLoad > 1.02) {
        // The further past capacity the grid is, the likelier it trips.
        const risk = Math.min(0.6, (state.gridLoad - 1.02) * 0.35) * dt;
        if (Math.random() < risk) {
            state.blackoutTimer = BLACKOUT_DURATION;
            state.blackout = true;
            (window as any).__GAME_UI__?.showNotification?.('BLACKOUT — GRID OVERLOADED', true);
            (window as any).__GAME_UI__?.logFeed?.(
                '<span style="color:#e74c3c;">BLACKOUT. BUILD GENERATION OR SHED LOAD.</span>');
        }
    } else {
        state.blackout = false;
    }

    state.powerFactor = computePowerFactor(state);
}

/**
 * Production multiplier from the grid.
 *
 * Deliberately not a cliff: the city degrades through a strained band before it
 * fails, so the player gets a visible warning in the HUD rather than falling
 * off an edge with no notice.
 */
function computePowerFactor(state: CityState): number {
    if (state.blackout) return 0.12;
    if (state.energyProduction <= 0) return state.energyConsumption > 0 ? 0.12 : 1;
    if (state.gridLoad <= SAFE_LOAD) return 1;
    if (state.gridLoad <= 1) {
        // 0.85 -> 1.00 maps to 1.00 -> 0.88
        return 1 - (state.gridLoad - SAFE_LOAD) * 0.8;
    }
    // Past capacity everything shares what generation there is.
    return Math.max(0.1, 0.88 * (1 / state.gridLoad));
}

/** Human-readable grid status for the HUD. */
export function gridStatus(state: CityState): { label: string; color: string } {
    if (state.blackout) return { label: 'BLACKOUT', color: '#e74c3c' };
    if (state.energyProduction <= 0 && state.energyConsumption > 0) {
        return { label: 'NO GENERATION', color: '#e74c3c' };
    }
    if (state.gridLoad > 1) return { label: 'OVERLOADED', color: '#e74c3c' };
    if (state.gridLoad > SAFE_LOAD) return { label: 'STRAINED', color: '#f39c12' };
    return { label: 'STABLE', color: '#2ecc71' };
}
