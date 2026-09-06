import type { CityState } from './state/CityState';

/**
 * AI agents (Phase 10).
 *
 * Agent Hubs used to be a building that produced nothing. They now provide
 * slots, and the player spends Compute and Energy to fill those slots with
 * specialists. Each type has one clearly-stated effect that another system
 * actually reads — no agent here is cosmetic.
 */

export interface AgentSpec {
    id: string;
    name: string;
    icon: string;
    description: string;
    /** What this agent measurably does, shown in the panel. */
    effect: string;
    /** One-off cash cost to deploy. */
    cost: number;
    /** Continuous compute draw while deployed. */
    computeC: number;
    /** Continuous energy draw in MW. */
    energyC: number;
    requiresTech?: string;
}

export const AGENT_SPECS: AgentSpec[] = [
    {
        id: 'coding', name: 'Coding Agent', icon: '⌨',
        description: 'Writes and maintains the models your offices run.',
        effect: '+4% token output each, up to +60%',
        cost: 2500, computeC: 30, energyC: 4,
    },
    {
        id: 'research', name: 'Research Agent', icon: '🔬',
        description: 'Runs experiments around the clock.',
        effect: '+6% research each, up to +90%',
        cost: 3200, computeC: 45, energyC: 6,
    },
    {
        id: 'trading', name: 'Trading Agent', icon: '📈',
        description: 'Works the token market on the city\'s behalf.',
        effect: '+3% revenue each, up to +45%',
        cost: 4000, computeC: 40, energyC: 5,
    },
    {
        id: 'security', name: 'Security Agent', icon: '🛡',
        description: 'Watches the perimeter and the network.',
        effect: '-12% cyberattack damage each',
        cost: 3000, computeC: 25, energyC: 4,
    },
    {
        id: 'traffic', name: 'Traffic Agent', icon: '🚦',
        description: 'Retimes every signal in the district.',
        effect: '+6% road capacity each',
        cost: 2200, computeC: 20, energyC: 3,
    },
    {
        id: 'medical', name: 'Medical Agent', icon: '⚕',
        description: 'Triage, diagnostics and outreach for residents.',
        effect: 'Serves 2,500 residents each, raising happiness',
        cost: 2800, computeC: 28, energyC: 4,
        requiresTech: 'multimodal',
    },
    {
        id: 'grid', name: 'Grid Agent', icon: '⚡',
        description: 'Balances load across the whole network.',
        effect: '-4% city energy draw each, up to -40%',
        cost: 5000, computeC: 50, energyC: 2,
        requiresTech: 'smartgrid',
    },
];

export function specById(id: string): AgentSpec | undefined {
    return AGENT_SPECS.find(a => a.id === id);
}

export function deployedCount(state: CityState, id: string): number {
    return state.agents[id] ?? 0;
}

/** Total agents across every type. */
export function totalDeployed(state: CityState): number {
    return Object.values(state.agents).reduce((a, b) => a + b, 0);
}

/**
 * Try to deploy one agent. Returns a reason string on failure so the UI can
 * tell the player exactly what is missing rather than silently doing nothing.
 */
export function deployAgent(state: CityState, id: string): string | null {
    const spec = specById(id);
    if (!spec) return 'Unknown agent type';
    if (spec.requiresTech && !state.unlockedTech.includes(spec.requiresTech)) {
        return `Requires ${spec.requiresTech.toUpperCase()} research`;
    }
    if (totalDeployed(state) >= state.agentCapacity) {
        return 'No free agent slots — build or upgrade an Agent Command';
    }
    if (state.revenue < spec.cost) {
        return `Need $${spec.cost.toLocaleString()}`;
    }
    state.revenue -= spec.cost;
    state.agents[id] = deployedCount(state, id) + 1;
    return null;
}

/** Recall one agent, refunding half its deployment cost. */
export function recallAgent(state: CityState, id: string): string | null {
    if (deployedCount(state, id) <= 0) return 'None deployed';
    const spec = specById(id);
    state.agents[id] = deployedCount(state, id) - 1;
    if (spec) state.revenue += Math.floor(spec.cost * 0.5);
    return null;
}

/** The continuous draw of everything currently deployed. */
export function agentUpkeep(state: CityState): { compute: number; energy: number } {
    let compute = 0, energy = 0;
    for (const spec of AGENT_SPECS) {
        const n = deployedCount(state, spec.id);
        compute += spec.computeC * n;
        energy += spec.energyC * n;
    }
    return { compute, energy };
}

/**
 * Every multiplier the deployed agents apply, resolved once per tick.
 * Each is capped so stacking one type forever stops paying off.
 */
export interface AgentEffects {
    tokenMult: number;
    researchMult: number;
    revenueMult: number;
    /** 0..1 reduction applied to cyberattack damage. */
    attackResist: number;
    trafficAgents: number;
    /** Agents that serve residents directly, for AI adoption. */
    serviceAgents: number;
    /** Multiplier on total city energy draw. */
    energyMult: number;
}

export function agentEffects(state: CityState): AgentEffects {
    const n = (id: string) => deployedCount(state, id);
    return {
        tokenMult:    1 + Math.min(0.60, n('coding')   * 0.04),
        researchMult: 1 + Math.min(0.90, n('research') * 0.06),
        revenueMult:  1 + Math.min(0.45, n('trading')  * 0.03),
        attackResist:     Math.min(0.85, n('security') * 0.12),
        trafficAgents: n('traffic'),
        serviceAgents: n('medical') + n('coding') * 0.25,
        energyMult:   1 - Math.min(0.40, n('grid')     * 0.04),
    };
}

export function agentSystem(state: CityState) {
    state.agentsDeployed = totalDeployed(state);
    // A blackout or a compute shortage does not delete agents, but the economy
    // system already scales their benefit by powerFactor, so nothing is free.
}
