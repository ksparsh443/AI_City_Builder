/**
 * The city's single source of truth.
 *
 * Everything the simulation knows lives on one object. `globalResources` in
 * EconomySystem is a re-export of this exact reference rather than a copy, so
 * the twenty-odd places that already read `globalResources.revenue` keep
 * working while every new system reads and writes the same fields.
 *
 * Rules for anything added here:
 *  - a field belongs here only if more than one system needs it;
 *  - it is a plain number, string or boolean so the save system can round-trip
 *    it without custom serialisation;
 *  - nothing in this file computes anything. Systems own the maths.
 */

/** City play styles. Chosen at deploy, they bias the whole run. */
export type Archetype = 'corporate' | 'research' | 'green' | 'autonomous' | 'industrial';

/** Mayor specialisations, earned rather than chosen. */
export type MayorSpec = 'none' | 'tech' | 'industrial' | 'green' | 'research';

export interface CityState {
    // ── Money ────────────────────────────────────────────────────────
    revenue: number;
    revenueRate: number;

    // ── AI resource chain ────────────────────────────────────────────
    compute: number;
    data: number;
    research: number;
    /** Spendable research currency; `research` is the lifetime total. */
    researchPoints: number;
    researchRate: number;

    totalTokensProduced: number;
    totalTokensDemanded: number;
    tokenMarketPrice: number;

    cityEfficiency: number;
    surgeTimer: number;
    glitchCount: number;
    marketVolatility: number;

    // ── Population (Phase 3) ─────────────────────────────────────────
    population: number;
    housingCapacity: number;
    jobs: number;
    employed: number;
    /** 0..1 */
    unemployment: number;
    /** 0..1, drives migration and growth. */
    happiness: number;
    /** 0..1, share of citizens living with AI services. */
    aiAdoption: number;
    /** People per second, may be negative when the city is failing. */
    migrationRate: number;
    /** Working-age share of the population that can hold a job. */
    workforce: number;

    // ── Energy (Phase 5) ─────────────────────────────────────────────
    /** MW available. */
    energyProduction: number;
    /** MW drawn by buildings, homes and agents. */
    energyConsumption: number;
    /** consumption / production, 0..n. Over 1 is an overload. */
    gridLoad: number;
    /** Multiplier applied to all production while the grid is strained. */
    powerFactor: number;
    blackout: boolean;
    blackoutTimer: number;
    /** 0..1 share of generation that is renewable. */
    renewableShare: number;

    // ── Traffic (Phase 12) ───────────────────────────────────────────
    trafficDemand: number;
    trafficCapacity: number;
    /** 0..1 */
    congestion: number;

    // ── Agents (Phase 10) ────────────────────────────────────────────
    /** kind -> deployed count. */
    agents: Record<string, number>;

    /** Civic utility vehicles (Phase 14): kind -> units owned. */
    fleet: Record<string, number>;

    /** Furniture placed in interiors (Phase 17): item id -> count. */
    furniture: Record<string, number>;
    agentCapacity: number;
    agentsDeployed: number;

    // ── Research tree (Phase 7) ──────────────────────────────────────
    /** Ids of unlocked technologies. */
    unlockedTech: string[];

    // ── Missions (Phase 8) ───────────────────────────────────────────
    completedMissions: string[];
    activeMissionId: string | null;

    // ── Events (Phase 9) ─────────────────────────────────────────────
    /** Currently running event id, or null. */
    activeEventId: string | null;
    eventCooldown: number;
    /** Multipliers an event is applying right now. 1 = no effect. */
    eventComputeMult: number;
    eventDataMult: number;
    eventRevenueMult: number;
    eventEnergyMult: number;
    eventTimer: number;

    // ── Progression ──────────────────────────────────────────────────
    era: string;
    eraBonus: number;
    archetype: Archetype;
    mayorSpec: MayorSpec;
    xp: number;
    cityValue: number;

    // ── Endgame (Phase 19) ───────────────────────────────────────────
    agiProgress: number;
    agiAchieved: boolean;
    newGamePlus: number;

    // ── Bookkeeping ──────────────────────────────────────────────────
    /** Seconds of simulated time since the run started. */
    elapsed: number;
    /** Seconds to AGI, recorded when it is reached. Null until then. */
    agiTime: number | null;
}

/** A fresh city. `newGamePlus` carries over between runs; nothing else does. */
export function createInitialState(newGamePlus = 0): CityState {
    return {
        revenue: 25000,
        revenueRate: 0,

        compute: 0,
        data: 0,
        research: 0,
        researchPoints: 0,
        researchRate: 0,

        totalTokensProduced: 0,
        totalTokensDemanded: 0,
        tokenMarketPrice: 0.05,

        cityEfficiency: 1.0,
        surgeTimer: 45,
        glitchCount: 0,
        marketVolatility: 1.0,

        population: 0,
        housingCapacity: 0,
        jobs: 0,
        employed: 0,
        unemployment: 0,
        happiness: 0.72,
        aiAdoption: 0,
        migrationRate: 0,
        workforce: 0,

        energyProduction: 0,
        energyConsumption: 0,
        gridLoad: 0,
        powerFactor: 1,
        blackout: false,
        blackoutTimer: 0,
        renewableShare: 0,

        trafficDemand: 0,
        trafficCapacity: 400,
        congestion: 0,

        agents: {},
        fleet: {},
        furniture: {},
        agentCapacity: 0,
        agentsDeployed: 0,

        unlockedTech: [],

        completedMissions: [],
        activeMissionId: null,

        activeEventId: null,
        eventCooldown: 150,
        eventComputeMult: 1,
        eventDataMult: 1,
        eventRevenueMult: 1,
        eventEnergyMult: 1,
        eventTimer: 0,

        era: 'Classic ML',
        eraBonus: 1,
        archetype: 'corporate',
        mayorSpec: 'none',
        xp: 0,
        cityValue: 0,

        agiProgress: 0,
        agiAchieved: false,
        newGamePlus,

        elapsed: 0,
        agiTime: null,
    };
}

/**
 * The live state. Mutated in place — never reassigned — because
 * `globalResources` and `window.globalResources` alias this same object.
 */
export const cityState: CityState = createInitialState();

/** Overwrite every field in place, preserving the object identity. */
export function replaceState(next: CityState) {
    Object.assign(cityState, next);
}

/** True once the player has unlocked a technology. */
export function hasTech(id: string): boolean {
    return cityState.unlockedTech.includes(id);
}
