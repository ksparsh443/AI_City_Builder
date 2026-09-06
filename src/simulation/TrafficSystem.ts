import type { CityState } from './state/CityState';

/**
 * Traffic (Phase 12).
 *
 * "Traffic Flow: Optimal" was a hard-coded string. Demand now comes from
 * population and from what each building generates; capacity comes from the
 * road grid plus transit infrastructure; congestion is the ratio, and it feeds
 * back into happiness and into how much work actually gets done.
 */

/** Cars per minute generated per resident commuting. */
const TRIPS_PER_CAPITA = 0.019;

/**
 * Capacity of the base road grid before any transit is built.
 *
 * The street network is a 35x35 grid of 125-unit blocks, so it carries a real
 * city. 400 was a placeholder that gridlocked the map at any population.
 */
export const BASE_ROAD_CAPACITY = 3200;

export interface TrafficInputs {
    /** Cars/min from buildings. Transit hubs contribute a negative number. */
    buildingTrips: number;
    /** Extra capacity from transit hubs and arcologies. */
    extraCapacity: number;
    /** Traffic agents deployed, each smoothing flow. */
    trafficAgents: number;
    /** True once autonomous routing is researched. */
    autonomousRouting: boolean;
}

export function trafficSystem(state: CityState, inputs: TrafficInputs, dt: number) {
    const demand = Math.max(0,
        state.population * TRIPS_PER_CAPITA + inputs.buildingTrips);

    let capacity = BASE_ROAD_CAPACITY + inputs.extraCapacity;
    // Each traffic agent squeezes more out of the same tarmac; autonomous
    // routing lifts the whole network.
    capacity *= 1 + inputs.trafficAgents * 0.06;
    if (inputs.autonomousRouting) capacity *= 1.35;

    state.trafficDemand = demand;
    state.trafficCapacity = capacity;

    const raw = capacity > 0 ? Math.max(0, demand / capacity - 0.55) / 1.2 : 1;
    const target = Math.max(0, Math.min(1, raw));
    // Congestion builds and clears gradually rather than snapping, so a new
    // transit hub visibly relieves the city over a few seconds.
    state.congestion += (target - state.congestion) * Math.min(1, dt * 0.5);
}

/** Multiplier on economic output from how well people can move around. */
export function trafficFactor(state: CityState): number {
    return 1 - state.congestion * 0.22;
}

export function trafficStatus(state: CityState): { label: string; color: string } {
    if (state.congestion > 0.7) return { label: 'GRIDLOCK', color: '#e74c3c' };
    if (state.congestion > 0.4) return { label: 'CONGESTED', color: '#f39c12' };
    if (state.congestion > 0.15) return { label: 'BUSY', color: '#f1c40f' };
    return { label: 'OPTIMAL', color: '#2ecc71' };
}
