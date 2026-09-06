export enum BuildingType {
    Empty = 0,
    DataCenter = 1,
    GPUCluster = 2,
    ResearchLab = 3,
    SmallModel = 4,
    MediumModel = 5,
    LLMTower = 6,
    VLMVilla = 7,
    InferenceFactory = 8,
    AgentHub = 9,
    SingularityNexus = 10,
    GunStore = 11,
    Landmark = 12,
    // Phase 5 — generation. The grid is a real constraint now, so the city
    // needs something to put power on it.
    PowerPlant = 13,
    SolarFarm = 14,
    FusionPlant = 15,
    // Phase 3 — housing. Population needs somewhere to live before it grows.
    Housing = 16,
    Arcology = 17,
    // Phase 12 — moves people without adding cars.
    TransitHub = 18,
    // Phase 19 — the endgame structure.
    AGICore = 19
}

export interface BuildingConfig {
    name: string;
    cost: number;
    maintenance: number;
    dataP: number;
    dataC: number;
    compP: number;
    compC: number;
    resP: number;
    tokensP: number;
    tokensC: number;
    color: number;
    description: string;
    isMoneyMaker: boolean;
    heightScale?: number; // For benchmark alignment

    // ── Phase 4/5/3: the rest of the input-output table ──────────────
    /** MW drawn from the grid while running. */
    energyC: number;
    /** MW put onto the grid. */
    energyP: number;
    /** Jobs created. Population fills these; unfilled jobs throttle output. */
    jobs: number;
    /** People this building can house. */
    housing: number;
    /** Cars per minute this building pulls onto the road network. */
    traffic: number;
    /** Road capacity added, for transit infrastructure. */
    roadCapacity: number;
    /** AI agents this building can host. */
    agentSlots: number;
    /** True when generation counts toward the renewable share. */
    renewable?: boolean;
    /** Technology id required before this can be built, if any. */
    requiresTech?: string;
    /** Highest level this building can be upgraded to (Phase 6). */
    maxLevel: number;
}

/**
 * Per-level scaling (Phase 6).
 *
 * Output grows faster than draw, so upgrading is always worth it in isolation —
 * but draw grows fast enough that a city which upgrades without building
 * generation browns out. That tension is the point.
 */
export const LEVEL_CURVE = {
    /** Output multiplier at level n: OUTPUT ** (n - 1). */
    OUTPUT: 1.85,
    /** Energy and maintenance multiplier at level n. */
    UPKEEP: 1.55,
    /** Cost of the upgrade to level n, as a multiple of the base cost. */
    COST: 1.7,
    /** Visual height multiplier per level. */
    SCALE: 1.14,
} as const;

/** Production multiplier for a building at `level`. */
export function outputAtLevel(level: number): number {
    return Math.pow(LEVEL_CURVE.OUTPUT, Math.max(0, level - 1));
}

/** Energy/maintenance multiplier for a building at `level`. */
export function upkeepAtLevel(level: number): number {
    return Math.pow(LEVEL_CURVE.UPKEEP, Math.max(0, level - 1));
}

/** Cash cost to take a building from `level` to `level + 1`. */
export function upgradeCost(base: number, level: number): number {
    return Math.floor(base * 0.8 * Math.pow(LEVEL_CURVE.COST, Math.max(0, level - 1)));
}

export const BuildingConfigs: Record<number, BuildingConfig> = {
    [BuildingType.DataCenter]: {
        name: "Data Warehouse",
        description: "Produces raw data. Foundation of AI training.",
        cost: 600, maintenance: 12, dataP: 40, dataC: 0, compP: 0, compC: 10, resP: 0, tokensP: 0, tokensC: 5, color: 0x00ffff, isMoneyMaker: false, energyC: 18, energyP: 0, jobs: 40, housing: 0, traffic: 6, roadCapacity: 0, agentSlots: 0, maxLevel: 10
    },
    [BuildingType.GPUCluster]: {
        name: "GPU Power Grid",
        description: "Industrial compute output. High energy demand.",
        cost: 1500, maintenance: 80, dataP: 0, dataC: 10, compP: 250, compC: 0, resP: 0, tokensP: 0, tokensC: 50, color: 0xffaa00, isMoneyMaker: false, energyC: 90, energyP: 0, jobs: 25, housing: 0, traffic: 4, roadCapacity: 0, agentSlots: 0, maxLevel: 10
    },
    [BuildingType.ResearchLab]: {
        name: "AI University",
        description: "Academics researching new tech. Generates Research.",
        cost: 2500, maintenance: 150, dataP: 0, dataC: 20, compP: 0, compC: 40, resP: 25, tokensP: 0, tokensC: 100, color: 0x00ff00, isMoneyMaker: false, energyC: 45, energyP: 0, jobs: 180, housing: 0, traffic: 22, roadCapacity: 0, agentSlots: 2, maxLevel: 10
    },
    [BuildingType.SmallModel]: {
        name: "Edge AI Office",
        description: "Standard model. Reliable but low profit.",
        cost: 450, maintenance: 25, dataP: 0, dataC: 5, compP: 0, compC: 15, resP: 2, tokensP: 500, tokensC: 0, color: 0x8888ff, isMoneyMaker: true, energyC: 10, energyP: 0, jobs: 60, housing: 0, traffic: 10, roadCapacity: 0, agentSlots: 1, maxLevel: 10
    },
    [BuildingType.LLMTower]: {
        name: "Core LLM Tower",
        description: "The crown jewel. Massive revenue potential.",
        cost: 12000, maintenance: 800, dataP: 0, dataC: 150, compP: 0, compC: 600, resP: 20, tokensP: 8000, tokensC: 0, color: 0xff00ff, isMoneyMaker: true, energyC: 260, energyP: 0, jobs: 900, housing: 0, traffic: 90, roadCapacity: 0, agentSlots: 6, maxLevel: 10
    },
    [BuildingType.VLMVilla]: {
        name: "Multimodal Villa",
        description: "VLM systems producing high-value media tokens.",
        cost: 5000, maintenance: 300, dataP: 0, dataC: 80, compP: 0, compC: 200, resP: 15, tokensP: 3500, tokensC: 0, color: 0xe056fd, isMoneyMaker: true, energyC: 120, energyP: 0, jobs: 380, housing: 220, traffic: 40, roadCapacity: 0, agentSlots: 3, maxLevel: 10
    },
    [BuildingType.InferenceFactory]: {
        name: "Inference Factory",
        description: "Mass-production of mid-tier AI tokens.",
        cost: 3500, maintenance: 200, dataP: 0, dataC: 40, compP: 0, compC: 120, resP: 5, tokensP: 2000, tokensC: 0, color: 0x686de0, isMoneyMaker: true, energyC: 70, energyP: 0, jobs: 300, housing: 0, traffic: 34, roadCapacity: 0, agentSlots: 2, maxLevel: 10
    },
    [BuildingType.AgentHub]: {
        name: "Agent Command",
        description: "Autonomous agents that boost city efficiency.",
        cost: 4000, maintenance: 400, dataP: 5, dataC: 0, compP: 0, compC: 100, resP: 10, tokensP: 0, tokensC: 500, color: 0xbadc58, isMoneyMaker: false, energyC: 55, energyP: 0, jobs: 120, housing: 0, traffic: 12, roadCapacity: 0, agentSlots: 25, maxLevel: 10
    },
    [BuildingType.SingularityNexus]: {
        name: "Singularity Nexus",
        description: "A monument to the infinite. Generates massive wealth.",
        cost: 50000, maintenance: 2000, dataP: 0, dataC: 500, compP: 0, compC: 2000, resP: 100, tokensP: 50000, tokensC: 0, color: 0xffffff, isMoneyMaker: true, energyC: 900, energyP: 0, jobs: 2500, housing: 0, traffic: 180, roadCapacity: 0, agentSlots: 40, maxLevel: 5
    },
    [BuildingType.MediumModel]: {
        name: "Mid-Tier Model Hub",
        description: "Medium-scale AI model. Good balance of cost and output.",
        cost: 2200, maintenance: 120, dataP: 0, dataC: 25, compP: 0, compC: 80, resP: 8, tokensP: 2500, tokensC: 0, color: 0xaa44ff, isMoneyMaker: true, energyC: 35, energyP: 0, jobs: 220, housing: 0, traffic: 26, roadCapacity: 0, agentSlots: 2, maxLevel: 10
    },
    [BuildingType.GunStore]: {
        name: "Ammu-Nation Node",
        description: "Tactical armament terminal. Unlocks heavy weaponry.",
        cost: 2000, maintenance: 50, dataP: 0, dataC: 10, compP: 0, compC: 20, resP: 0, tokensP: 0, tokensC: 50, color: 0xff3333, isMoneyMaker: false, energyC: 8, energyP: 0, jobs: 20, housing: 0, traffic: 8, roadCapacity: 0, agentSlots: 0, maxLevel: 3
    },
    [BuildingType.Landmark]: {
        name: "Neural Landmark",
        description: "Pre-existing industry titan. Boosts local compute.",
        cost: 0, maintenance: 0, dataP: 10, dataC: 0, compP: 10, compC: 0, resP: 5, tokensP: 0, tokensC: 0, color: 0xf1c40f, isMoneyMaker: false, energyC: 15, energyP: 0, jobs: 250, housing: 0, traffic: 30, roadCapacity: 0, agentSlots: 1, maxLevel: 1
    }
,
    // ── Phase 5: generation ──────────────────────────────────────────
    [BuildingType.PowerPlant]: {
        name: "Gas Power Plant",
        description: "Cheap, dirty baseload. 400 MW onto the grid, and it hurts happiness.",
        cost: 6000, maintenance: 110, dataP: 0, dataC: 0, compP: 0, compC: 0, resP: 0, tokensP: 0, tokensC: 0,
        color: 0xff7043, isMoneyMaker: false,
        energyC: 0, energyP: 400, jobs: 140, housing: 0, traffic: 14, roadCapacity: 0, agentSlots: 0, maxLevel: 10
    },
    [BuildingType.SolarFarm]: {
        name: "Solar Array",
        description: "Clean 150 MW. Output follows the sun, so it fades at night.",
        cost: 4500, maintenance: 35, dataP: 0, dataC: 0, compP: 0, compC: 0, resP: 0, tokensP: 0, tokensC: 0,
        color: 0x4fc3f7, isMoneyMaker: false, renewable: true,
        energyC: 0, energyP: 150, jobs: 25, housing: 0, traffic: 3, roadCapacity: 0, agentSlots: 0, maxLevel: 10
    },
    [BuildingType.FusionPlant]: {
        name: "Fusion Reactor",
        description: "2 GW of clean baseload that never dips. Requires fusion research.",
        cost: 90000, maintenance: 1800, dataP: 0, dataC: 0, compP: 0, compC: 0, resP: 0, tokensP: 0, tokensC: 0,
        color: 0x00e5ff, isMoneyMaker: false, renewable: true, requiresTech: 'fusion',
        energyC: 0, energyP: 2000, jobs: 400, housing: 0, traffic: 20, roadCapacity: 0, agentSlots: 0, maxLevel: 5
    },

    // ── Phase 3: housing ─────────────────────────────────────────────
    [BuildingType.Housing]: {
        name: "Residential Block",
        description: "Homes 800 citizens. Population cannot grow past its housing.",
        cost: 1800, maintenance: 10, dataP: 0, dataC: 0, compP: 0, compC: 0, resP: 0, tokensP: 0, tokensC: 20,
        color: 0x81c784, isMoneyMaker: false,
        energyC: 14, energyP: 0, jobs: 12, housing: 800, traffic: 0, roadCapacity: 0, agentSlots: 0, maxLevel: 10
    },
    [BuildingType.Arcology]: {
        name: "Arcology Spire",
        description: "A vertical district. 12,000 residents and its own solar skin.",
        cost: 42000, maintenance: 900, dataP: 0, dataC: 0, compP: 0, compC: 0, resP: 0, tokensP: 0, tokensC: 300,
        color: 0x26a69a, isMoneyMaker: false, renewable: true, requiresTech: 'arcology',
        energyC: 120, energyP: 180, jobs: 900, housing: 12000, traffic: 0, roadCapacity: 60, agentSlots: 4, maxLevel: 8
    },

    // ── Phase 12: transport ──────────────────────────────────────────
    [BuildingType.TransitHub]: {
        name: "Transit Hub",
        description: "Metro interchange. Adds road capacity and takes cars off the grid.",
        cost: 5200, maintenance: 180, dataP: 2, dataC: 0, compP: 0, compC: 10, resP: 0, tokensP: 0, tokensC: 40,
        color: 0xffca28, isMoneyMaker: false, requiresTech: 'transit',
        energyC: 30, energyP: 0, jobs: 200, housing: 0, traffic: -140, roadCapacity: 320, agentSlots: 2, maxLevel: 10
    },

    // ── Phase 19: endgame ────────────────────────────────────────────
    [BuildingType.AGICore]: {
        name: "AGI Core",
        description: "The reason the city exists. Everything the run has built feeds this.",
        cost: 250000, maintenance: 6000, dataP: 0, dataC: 4000, compP: 0, compC: 12000, resP: 400, tokensP: 120000, tokensC: 0,
        color: 0xffffff, isMoneyMaker: true, requiresTech: 'agi',
        energyC: 4000, energyP: 0, jobs: 6000, housing: 0, traffic: 260, roadCapacity: 0, agentSlots: 200, maxLevel: 3
    }
};

export const NeuralLandmarks = [
    { name: "GPT-4o Citadel", color: 0x74aa9c, score: 88, pos: {x: 150, z: 150} },
    { name: "Claude 3.5 Opus Spire", color: 0xd97757, score: 86, pos: {x: -150, z: 150} },
    { name: "Llama-3 Overlook", color: 0x0668E1, score: 82, pos: {x: 150, z: -150} },
    { name: "Mistral Large Obelisk", color: 0xf5d142, score: 78, pos: {x: -150, z: -150} },
    { name: "PostgreSQL Foundation", color: 0x336791, score: 95, pos: {x: 300, z: 0} },
    { name: "MongoDB Nexus", color: 0x47A248, score: 70, pos: {x: -300, z: 0} },
    { name: "Pinecone Vector Spire", color: 0x241f31, score: 75, pos: {x: 0, z: 300} },
    { name: "Hugging Face Plaza", color: 0xFFD21E, score: 90, pos: {x: 0, z: -300} }
];