import type { CityState } from './state/CityState';

/**
 * Population, employment and happiness (Phase 3).
 *
 * Population is not a score — it is the labour supply. Buildings offer `jobs`;
 * the share of those jobs the city can actually staff throttles what every
 * building produces, which is what makes housing a real prerequisite for
 * industry rather than a decoration.
 *
 * The loop is:
 *   housing caps population -> population supplies workforce -> workforce
 *   staffs jobs -> staffed jobs produce -> production and services set
 *   happiness -> happiness drives migration -> migration moves population.
 */

/** Share of residents who are of working age and looking for work. */
const WORKFORCE_RATIO = 0.62;

/** People per second at full attraction, per 1,000 spare homes. */
const MIGRATION_RATE = 5.5;

/** Happiness moves this fast toward its target, per second. */
const HAPPINESS_LERP = 0.25;

/** Aggregates the buildings contribute, summed by the economy system. */
export interface PopulationInputs {
    housingCapacity: number;
    jobs: number;
    /** 0..1 — power available. A browned-out city is a miserable one. */
    powerFactor: number;
    /** 0..1 — road congestion. */
    congestion: number;
    /** Count of AI agents improving city services. */
    serviceAgents: number;
    /** Buildings currently hallucinating; visible failures upset people. */
    glitchCount: number;
    /** Gas plants and similar, which cost goodwill. */
    dirtyGeneration: number;
    totalGeneration: number;
}

/**
 * What the city can currently staff, expressed as a 0..1 multiplier on
 * production. A city with more jobs than workers runs its buildings
 * short-handed; one with spare workers runs them at full tilt.
 */
export function staffingFactor(state: CityState): number {
    if (state.jobs <= 0) return 1;
    return Math.min(1, state.workforce / state.jobs);
}

export function populationSystem(state: CityState, inputs: PopulationInputs, dt: number) {
    state.housingCapacity = inputs.housingCapacity;
    state.jobs = inputs.jobs;

    // ── Employment ───────────────────────────────────────────────────
    state.workforce = state.population * WORKFORCE_RATIO;
    state.employed = Math.min(state.workforce, state.jobs);
    state.unemployment = state.workforce > 0
        ? 1 - state.employed / state.workforce
        : 0;

    // ── AI adoption ──────────────────────────────────────────────────
    // Every deployed agent serves a slice of the population. Adoption is what
    // the endgame and several technologies read.
    const served = inputs.serviceAgents * 2500;
    state.aiAdoption = state.population > 0
        ? Math.min(1, served / state.population)
        : 0;

    // ── Happiness ────────────────────────────────────────────────────
    // Starts from a neutral baseline and is pushed around by the things a
    // resident would actually notice: no job, no power, gridlock, visible AI
    // failures, and smog from fossil generation.
    let target = 0.78;
    target -= state.unemployment * 0.45;
    target -= (1 - inputs.powerFactor) * 0.5;
    target -= inputs.congestion * 0.28;
    target -= Math.min(0.2, inputs.glitchCount * 0.02);
    if (inputs.totalGeneration > 0) {
        target -= (inputs.dirtyGeneration / inputs.totalGeneration) * 0.14;
    }
    // Overcrowding: living at 100% of housing is unpleasant.
    if (state.housingCapacity > 0) {
        const crowding = state.population / state.housingCapacity;
        if (crowding > 0.92) target -= Math.min(0.25, (crowding - 0.92) * 2.2);
    }
    target += state.aiAdoption * 0.18;
    target = Math.max(0.05, Math.min(1, target));

    state.happiness += (target - state.happiness) * Math.min(1, HAPPINESS_LERP * dt);

    // ── Migration ────────────────────────────────────────────────────
    // People move toward spare housing, and away from an unhappy city. Below
    // the neutral line the flow reverses and the city depopulates.
    const spare = Math.max(0, state.housingCapacity - state.population);
    const attraction = (state.happiness - 0.45) * 2;   // -0.8 .. +1.1
    let flow = (spare / 1000) * MIGRATION_RATE * attraction;

    // Jobs pull people in even when homes are tight; joblessness pushes out.
    const jobPull = state.jobs > state.workforce ? 0.35 : -0.2 * state.unemployment;
    flow += jobPull * (state.population / 5000);

    if (attraction < 0) {
        // Emigration is not limited by spare housing — unhappy people leave a
        // full city too.
        flow = attraction * (state.population / 2200);
    }

    state.migrationRate = flow;
    state.population = Math.max(0, state.population + flow * dt);

    // Housing is a hard ceiling; anyone above it has nowhere to sleep and goes.
    if (state.population > state.housingCapacity) {
        state.population += (state.housingCapacity - state.population) * Math.min(1, dt * 0.8);
    }
}
