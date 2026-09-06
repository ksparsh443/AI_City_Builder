import { BuildingType } from '../buildings/BuildingTypes';
import type { CityState } from './state/CityState';

/**
 * Technology tree (Phase 7).
 *
 * Ten branches, each a short chain rather than a wide web, so the player can
 * see where a branch leads before committing Research Points to it. Every node
 * has a concrete unlock — a building, a multiplier or a city mechanic — and
 * nothing here is a pure prerequisite with no effect of its own.
 */

export type TechBranch =
    | 'compute' | 'data' | 'robotics' | 'energy' | 'agents'
    | 'security' | 'transport' | 'multimodal' | 'advanced' | 'agi';

export interface Tech {
    id: string;
    name: string;
    branch: TechBranch;
    cost: number;
    /** Ids that must already be unlocked. */
    requires: string[];
    description: string;
    /** Buildings this makes available. */
    unlocksBuildings?: BuildingType[];
    /** Shown in the panel; the effect itself is applied by techEffects(). */
    effect: string;
}

export const TECH_BRANCHES: { id: TechBranch; name: string; color: string }[] = [
    { id: 'compute',    name: 'COMPUTE',     color: '#ffaa00' },
    { id: 'data',       name: 'DATA',        color: '#00ffff' },
    { id: 'energy',     name: 'ENERGY',      color: '#4fc3f7' },
    { id: 'robotics',   name: 'ROBOTICS',    color: '#ff8a65' },
    { id: 'agents',     name: 'AI AGENTS',   color: '#badc58' },
    { id: 'security',   name: 'SECURITY',    color: '#ef5350' },
    { id: 'transport',  name: 'TRANSPORT',   color: '#ffca28' },
    { id: 'multimodal', name: 'MULTIMODAL',  color: '#e056fd' },
    { id: 'advanced',   name: 'ADVANCED AI', color: '#ab47bc' },
    { id: 'agi',        name: 'AGI',         color: '#ffffff' },
];

export const TECHS: Tech[] = [
    // -- COMPUTE ------------------------------------------------------
    { id: 'parallel', name: 'Parallel Training', branch: 'compute', cost: 60, requires: [],
      description: 'Shard training across the whole cluster.', effect: '+20% compute output' },
    { id: 'tpu', name: 'Custom Accelerators', branch: 'compute', cost: 240, requires: ['parallel'],
      description: 'Silicon designed for your own workloads.', effect: '+35% compute, -15% compute energy' },
    { id: 'photonic', name: 'Photonic Interconnect', branch: 'compute', cost: 900, requires: ['tpu'],
      description: 'Light instead of copper between racks.', effect: '+60% compute output' },

    // -- DATA ---------------------------------------------------------
    { id: 'pipeline', name: 'Data Pipelines', branch: 'data', cost: 50, requires: [],
      description: 'Automated ingestion and cleaning.', effect: '+25% data output' },
    { id: 'synthetic', name: 'Synthetic Data', branch: 'data', cost: 300, requires: ['pipeline'],
      description: 'Generate training data from your own models.', effect: '+50% data output' },
    { id: 'worldmodel', name: 'World Models', branch: 'data', cost: 1100, requires: ['synthetic'],
      description: 'Data that models the city itself.', effect: '+40% data, +15% research' },

    // -- ENERGY -------------------------------------------------------
    { id: 'grid', name: 'Grid Engineering', branch: 'energy', cost: 80, requires: [],
      description: 'Higher-voltage distribution across districts.', effect: '+15% generation' },
    { id: 'smartgrid', name: 'Smart Grid', branch: 'energy', cost: 320, requires: ['grid'],
      description: 'Load balancing, and Grid Agents to run it.', effect: '-12% city draw, unlocks Grid Agent' },
    { id: 'storage', name: 'Grid Storage', branch: 'energy', cost: 700, requires: ['smartgrid'],
      description: 'Batteries carry solar through the night.', effect: 'Solar keeps 55% output after dark' },
    { id: 'fusion', name: 'Fusion Power', branch: 'energy', cost: 2600, requires: ['storage'],
      description: 'Clean baseload at gigawatt scale.', effect: 'Unlocks Fusion Reactor',
      unlocksBuildings: [BuildingType.FusionPlant] },

    // -- ROBOTICS -----------------------------------------------------
    { id: 'automation', name: 'Factory Automation', branch: 'robotics', cost: 140, requires: [],
      description: 'Robots take the night shift.', effect: '-20% jobs needed to staff a building' },
    { id: 'construction', name: 'Construction Drones', branch: 'robotics', cost: 420, requires: ['automation'],
      description: 'Buildings raise themselves.', effect: '-25% construction cost' },
    { id: 'arcology', name: 'Arcology Engineering', branch: 'robotics', cost: 1500, requires: ['construction'],
      description: 'A district stacked into one structure.', effect: 'Unlocks Arcology Spire',
      unlocksBuildings: [BuildingType.Arcology] },

    // -- AGENTS -------------------------------------------------------
    { id: 'toolformer', name: 'Tool Use', branch: 'agents', cost: 180, requires: [],
      description: 'Agents that can operate your own systems.', effect: '+2 agent slots per hub' },
    { id: 'swarm', name: 'Agent Swarms', branch: 'agents', cost: 620, requires: ['toolformer'],
      description: 'Agents that coordinate without a supervisor.', effect: '+50% agent effectiveness' },
    { id: 'selfimprove', name: 'Recursive Self-Improvement', branch: 'agents', cost: 2400, requires: ['swarm'],
      description: 'Agents that rewrite their own tooling.', effect: '+100% agent effectiveness' },

    // -- SECURITY -----------------------------------------------------
    { id: 'firewall', name: 'Neural Firewall', branch: 'security', cost: 120, requires: [],
      description: 'Inference-time intrusion detection.', effect: '-30% cyberattack damage' },
    { id: 'redteam', name: 'Continuous Red Team', branch: 'security', cost: 480, requires: ['firewall'],
      description: 'Attack yourself before anyone else does.', effect: '-50% attack damage, halves hallucinations' },
    { id: 'alignment', name: 'Alignment Research', branch: 'security', cost: 1800, requires: ['redteam'],
      description: 'Models that stay pointed where you aimed them.', effect: 'Buildings stop hallucinating' },

    // -- TRANSPORT ----------------------------------------------------
    { id: 'transit', name: 'Mass Transit', branch: 'transport', cost: 160, requires: [],
      description: 'Metro lines under the grid.', effect: 'Unlocks Transit Hub',
      unlocksBuildings: [BuildingType.TransitHub] },
    { id: 'autodrive', name: 'Autonomous Routing', branch: 'transport', cost: 560, requires: ['transit'],
      description: 'The whole fleet drives itself.', effect: '+35% road capacity' },
    { id: 'skyfreight', name: 'Aerial Freight', branch: 'transport', cost: 1400, requires: ['autodrive'],
      description: 'Cargo leaves the roads entirely.', effect: '-30% building traffic' },

    // -- MULTIMODAL ---------------------------------------------------
    { id: 'vision', name: 'Vision Models', branch: 'multimodal', cost: 260, requires: ['pipeline'],
      description: 'Models that see.', effect: '+25% token value' },
    { id: 'multimodal', name: 'Unified Multimodal', branch: 'multimodal', cost: 780, requires: ['vision'],
      description: 'One model across every modality.', effect: '+40% token value, unlocks Medical Agent' },
    { id: 'embodied', name: 'Embodied AI', branch: 'multimodal', cost: 2000, requires: ['multimodal', 'automation'],
      description: 'Models with hands.', effect: '+30% output on every building' },

    // -- ADVANCED -----------------------------------------------------
    { id: 'reasoning', name: 'Long-Horizon Reasoning', branch: 'advanced', cost: 1600, requires: ['photonic', 'worldmodel'],
      description: 'Models that plan across days, not turns.', effect: '+50% research and token output' },
    { id: 'distill', name: 'Distillation at Scale', branch: 'advanced', cost: 2200, requires: ['reasoning'],
      description: 'Frontier quality at edge cost.', effect: '-35% compute needed per token' },

    // -- AGI ----------------------------------------------------------
    { id: 'agi', name: 'AGI Architecture', branch: 'agi', cost: 6000, requires: ['distill', 'selfimprove', 'alignment'],
      description: 'Everything the city has learned, in one system.', effect: 'Unlocks the AGI Core',
      unlocksBuildings: [BuildingType.AGICore] },
];

export function techById(id: string): Tech | undefined {
    return TECHS.find(t => t.id === id);
}

/** True when every prerequisite of `tech` is already unlocked. */
export function isAvailable(state: CityState, tech: Tech): boolean {
    return tech.requires.every(r => state.unlockedTech.includes(r));
}

/**
 * Spend Research Points on a technology. Returns a reason on failure so the
 * panel can say why the button did nothing.
 */
export function research(state: CityState, id: string): string | null {
    const tech = techById(id);
    if (!tech) return 'Unknown technology';
    if (state.unlockedTech.includes(id)) return 'Already researched';
    if (!isAvailable(state, tech)) return 'Prerequisites not met';
    if (state.researchPoints < tech.cost) {
        return `Need ${Math.ceil(tech.cost - state.researchPoints)} more RP`;
    }
    state.researchPoints -= tech.cost;
    state.unlockedTech.push(id);
    return null;
}

/** Every building type the player has unlocked through research. */
export function unlockedBuildings(state: CityState): Set<BuildingType> {
    const set = new Set<BuildingType>();
    for (const id of state.unlockedTech) {
        techById(id)?.unlocksBuildings?.forEach(b => set.add(b));
    }
    return set;
}

/** Resolved multipliers from everything researched so far. */
export interface TechEffects {
    computeMult: number;
    dataMult: number;
    tokenMult: number;
    researchMult: number;
    generationMult: number;
    energyDrawMult: number;
    computePerTokenMult: number;
    jobsNeededMult: number;
    buildCostMult: number;
    trafficMult: number;
    roadCapacityMult: number;
    agentPower: number;
    attackResist: number;
    hallucinationMult: number;
    /** Fraction of solar output retained at night. */
    solarNightRetention: number;
    agentSlotBonus: number;
}

export function techEffects(state: CityState): TechEffects {
    const has = (id: string) => state.unlockedTech.includes(id);
    const e: TechEffects = {
        computeMult: 1, dataMult: 1, tokenMult: 1, researchMult: 1,
        generationMult: 1, energyDrawMult: 1, computePerTokenMult: 1,
        jobsNeededMult: 1, buildCostMult: 1, trafficMult: 1, roadCapacityMult: 1,
        agentPower: 1, attackResist: 0, hallucinationMult: 1,
        solarNightRetention: 0, agentSlotBonus: 0,
    };

    if (has('parallel'))    e.computeMult *= 1.20;
    if (has('tpu'))       { e.computeMult *= 1.35; e.energyDrawMult *= 0.85; }
    if (has('photonic'))    e.computeMult *= 1.60;

    if (has('pipeline'))    e.dataMult *= 1.25;
    if (has('synthetic'))   e.dataMult *= 1.50;
    if (has('worldmodel')) { e.dataMult *= 1.40; e.researchMult *= 1.15; }

    if (has('grid'))        e.generationMult *= 1.15;
    if (has('smartgrid'))   e.energyDrawMult *= 0.88;
    if (has('storage'))     e.solarNightRetention = 0.55;

    if (has('automation'))   e.jobsNeededMult *= 0.80;
    if (has('construction')) e.buildCostMult *= 0.75;

    if (has('toolformer'))   e.agentSlotBonus += 2;
    if (has('swarm'))        e.agentPower *= 1.5;
    if (has('selfimprove'))  e.agentPower *= 2.0;

    if (has('firewall'))   e.attackResist = Math.max(e.attackResist, 0.30);
    if (has('redteam'))  { e.attackResist = Math.max(e.attackResist, 0.50); e.hallucinationMult *= 0.5; }
    if (has('alignment'))  e.hallucinationMult = 0;

    if (has('autodrive'))   e.roadCapacityMult *= 1.35;
    if (has('skyfreight'))  e.trafficMult *= 0.70;

    if (has('vision'))      e.tokenMult *= 1.25;
    if (has('multimodal'))  e.tokenMult *= 1.40;
    if (has('embodied'))  { e.tokenMult *= 1.30; e.computeMult *= 1.30; e.dataMult *= 1.30; }

    if (has('reasoning')) { e.researchMult *= 1.50; e.tokenMult *= 1.50; }
    if (has('distill'))     e.computePerTokenMult *= 0.65;

    return e;
}
