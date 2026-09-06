import type { Archetype, CityState, MayorSpec } from './state/CityState';

/**
 * City archetypes (Phase 20) and mayor specialisation (Phase 18).
 *
 * The archetype is picked once at deploy and biases the whole run, so a
 * corporate city and a green city are genuinely different problems rather than
 * the same city with a different label. The mayor specialisation is *earned*
 * from how the city is actually run, which keeps it out of the way of the
 * opening minutes.
 */

export interface ArchetypeSpec {
    id: Archetype;
    name: string;
    tagline: string;
    /** Displayed trade-offs, each one applied in modifiersFor(). */
    perks: string[];
    color: string;
    startingFunds: number;
}

export const ARCHETYPES: ArchetypeSpec[] = [
    {
        id: 'corporate', name: 'CORPORATE', color: '#f1c40f',
        tagline: 'Maximise wealth. Everything is a line item.',
        startingFunds: 40000,
        perks: ['+25% revenue', '+60% starting funds', '-15% research output'],
    },
    {
        id: 'research', name: 'RESEARCH', color: '#00ff88',
        tagline: 'Maximise technology. Get to AGI first.',
        startingFunds: 18000,
        perks: ['+40% research output', '-20% tech costs', '-15% revenue'],
    },
    {
        id: 'green', name: 'GREEN', color: '#26a69a',
        tagline: 'Maximise sustainability. No smog, no shortcuts.',
        startingFunds: 22000,
        perks: ['+35% renewable generation', '-20% energy draw', '-25% fossil output'],
    },
    {
        id: 'autonomous', name: 'AUTONOMOUS', color: '#badc58',
        tagline: 'Maximise AI agents. Let the city run itself.',
        startingFunds: 20000,
        perks: ['+50% agent slots', '-30% agent cost', '-20% human job output'],
    },
    {
        id: 'industrial', name: 'INDUSTRIAL', color: '#ff8a65',
        tagline: 'Maximise manufacturing. Build big, build fast.',
        startingFunds: 30000,
        perks: ['-25% construction cost', '+30% compute output', '-20% happiness ceiling'],
    },
];

export function archetypeSpec(id: Archetype): ArchetypeSpec {
    return ARCHETYPES.find(a => a.id === id) ?? ARCHETYPES[0];
}

export interface ArchetypeModifiers {
    revenueMult: number;
    researchMult: number;
    computeMult: number;
    techCostMult: number;
    renewableMult: number;
    fossilMult: number;
    energyDrawMult: number;
    agentSlotMult: number;
    agentCostMult: number;
    buildCostMult: number;
    jobOutputMult: number;
    happinessCap: number;
}

export function modifiersFor(state: CityState): ArchetypeModifiers {
    const m: ArchetypeModifiers = {
        revenueMult: 1, researchMult: 1, computeMult: 1, techCostMult: 1,
        renewableMult: 1, fossilMult: 1, energyDrawMult: 1,
        agentSlotMult: 1, agentCostMult: 1, buildCostMult: 1,
        jobOutputMult: 1, happinessCap: 1,
    };

    switch (state.archetype) {
        case 'corporate':
            m.revenueMult = 1.25; m.researchMult = 0.85; break;
        case 'research':
            m.researchMult = 1.40; m.techCostMult = 0.80; m.revenueMult = 0.85; break;
        case 'green':
            m.renewableMult = 1.35; m.energyDrawMult = 0.80; m.fossilMult = 0.75; break;
        case 'autonomous':
            m.agentSlotMult = 1.50; m.agentCostMult = 0.70; m.jobOutputMult = 0.80; break;
        case 'industrial':
            m.buildCostMult = 0.75; m.computeMult = 1.30; m.happinessCap = 0.80; break;
    }

    // Mayor specialisation stacks on top of the archetype.
    switch (state.mayorSpec) {
        case 'tech':       m.computeMult *= 1.15; break;
        case 'industrial': m.buildCostMult *= 0.90; break;
        case 'green':      m.energyDrawMult *= 0.90; break;
        case 'research':   m.researchMult *= 1.20; break;
        case 'none':       break;
    }
    return m;
}

/**
 * Award a specialisation once the city has clearly leaned one way.
 * Only ever set once, so the player is not whipsawed between titles.
 */
export function updateMayorSpec(state: CityState): MayorSpec | null {
    if (state.mayorSpec !== 'none') return null;

    let earned: MayorSpec | null = null;
    if (state.agentsDeployed >= 20 || state.compute > 20000) earned = 'tech';
    else if (state.renewableShare > 0.8 && state.energyProduction > 1200) earned = 'green';
    else if (state.researchPoints + state.research > 4000) earned = 'research';
    else if (state.population > 60000 && state.jobs > 40000) earned = 'industrial';

    if (earned) {
        state.mayorSpec = earned;
        (window as any).__GAME_UI__?.showNotification?.(`TITLE EARNED: ${earned.toUpperCase()} MAYOR`);
    }
    return earned;
}
