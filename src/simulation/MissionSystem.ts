import type { CityState } from './state/CityState';

/**
 * Missions (Phase 8).
 *
 * There used to be two unrelated mission lists — one in the HUD and one in the
 * advisor — that never agreed with each other and paid nothing. This is the
 * single chain: short goals early, medium goals once the economy stands up, and
 * a long tail that leads to the AGI Core.
 *
 * Every mission states a requirement the player can act on, and pays a reward
 * that matters at the point they earn it.
 */

export interface MissionReward {
    money?: number;
    researchPoints?: number;
    /** Technology granted outright, bypassing its RP cost. */
    tech?: string;
}

export interface Mission {
    id: string;
    title: string;
    /** What the HUD shows as the current objective. */
    objective: string;
    /** Longer briefing shown in the missions panel. */
    brief: string;
    reward: MissionReward;
    /** Ids that must be complete before this one is offered. */
    requires: string[];
    /** 0..1 progress, for the objective bar. */
    progress: (s: CityState) => number;
}

const pct = (value: number, target: number) =>
    target <= 0 ? 1 : Math.max(0, Math.min(1, value / target));

export const MISSIONS: Mission[] = [
    {
        id: 'first_power', title: 'KEEP THE LIGHTS ON',
        objective: 'Build a power plant — 400 MW of headroom',
        brief: 'Nothing you build produces anything without power. Put generation on the grid before you put load on it.',
        reward: { money: 3000 }, requires: [],
        progress: s => pct(s.energyProduction, 400),
    },
    {
        id: 'first_company', title: 'FIRST AI COMPANY',
        objective: 'Build a Data Warehouse, a GPU Grid and an Edge AI Office',
        brief: 'Data feeds compute, compute feeds tokens, tokens feed the bank. Stand all three up and the chain starts turning.',
        reward: { money: 6000, researchPoints: 40 }, requires: ['first_power'],
        progress: s => pct(Math.min(s.totalTokensProduced, 400) / 400 * 50
            + Math.min(Math.max(s.compute, 0), 100) / 100 * 50, 100),
    },
    {
        id: 'housing', title: 'SOMEWHERE TO LIVE',
        objective: 'Reach 20,000 housing capacity',
        brief: 'Your buildings need staff and your staff need homes. Population cannot exceed housing, and unstaffed buildings run at a fraction of output.',
        reward: { money: 8000 }, requires: ['first_company'],
        progress: s => pct(s.housingCapacity, 20000),
    },
    {
        id: 'ai_boom', title: 'AI BOOM',
        objective: 'Reach a population of 50,000',
        brief: 'Word is getting out. Keep people employed, powered and moving, and they keep arriving.',
        reward: { money: 20000, researchPoints: 120 }, requires: ['housing'],
        progress: s => pct(s.population, 50000),
    },
    {
        id: 'research_lab', title: 'DIGITAL FOUNDATIONS',
        objective: 'Bank 300 Research Points',
        brief: 'Universities turn population and power into Research. Research is the only way to unlock the buildings that matter later.',
        reward: { money: 10000, tech: 'pipeline' }, requires: ['first_company'],
        progress: s => pct(s.researchPoints, 300),
    },
    {
        id: 'grid_stable', title: 'HOLD THE GRID',
        objective: 'Run below 85% grid load with 2,000 MW installed',
        brief: 'A big city on a strained grid produces less than a small city on a healthy one. Get ahead of your own demand.',
        reward: { money: 25000, researchPoints: 150 }, requires: ['ai_boom'],
        progress: s => Math.min(pct(s.energyProduction, 2000), s.gridLoad <= 0.85 ? 1 : 0.6),
    },
    {
        id: 'autonomous', title: 'AUTONOMOUS CITY',
        objective: 'Deploy 10 AI agents',
        brief: 'Build Agent Command hubs for slots, then fill them. Agents lift output, research, revenue and traffic without adding headcount.',
        reward: { money: 30000, researchPoints: 200 }, requires: ['research_lab'],
        progress: s => pct(s.agentsDeployed, 10),
    },
    {
        id: 'gpu_crisis', title: 'SURVIVE THE SQUEEZE',
        objective: 'Come through a crisis with efficiency above 60%',
        brief: 'Sooner or later the market turns against you. Keep the city running while an event is against you.',
        reward: { money: 40000, researchPoints: 250 }, requires: ['autonomous'],
        progress: s => (s.activeEventId && s.cityEfficiency > 0.6 ? 1 : 0.2),
    },
    {
        id: 'megacity', title: 'MEGACITY',
        objective: 'Reach a population of 250,000',
        brief: 'Arcologies stack a whole district into one structure. You will not get there on residential blocks alone.',
        reward: { money: 120000, researchPoints: 400 }, requires: ['grid_stable'],
        progress: s => pct(s.population, 250000),
    },
    {
        id: 'frontier', title: 'THE NEURAL LEAP',
        objective: 'Unlock Long-Horizon Reasoning',
        brief: 'The advanced branch needs the top of both COMPUTE and DATA first. It doubles what the rest of your city is worth.',
        reward: { money: 150000, researchPoints: 600 }, requires: ['autonomous', 'megacity'],
        progress: s => s.unlockedTech.includes('reasoning') ? 1
            : pct(s.unlockedTech.filter(t => ['photonic', 'worldmodel'].includes(t)).length, 2) * 0.8,
    },
    {
        id: 'agi', title: 'BUILD THE AGI CORE',
        objective: 'Research AGI Architecture and raise the Core',
        brief: 'Everything the city has built feeds one structure. See the AGI panel for the full requirement list.',
        reward: { money: 500000 }, requires: ['frontier'],
        progress: s => s.agiProgress,
    },
];

export function missionById(id: string): Mission | undefined {
    return MISSIONS.find(m => m.id === id);
}

/** Missions that are unlocked but not yet finished. */
export function availableMissions(s: CityState): Mission[] {
    return MISSIONS.filter(m =>
        !s.completedMissions.includes(m.id) &&
        m.requires.every(r => s.completedMissions.includes(r)));
}

/** The mission the HUD should be showing — the closest one to completion. */
export function primaryMission(s: CityState): Mission | null {
    const open = availableMissions(s);
    if (!open.length) return null;
    if (s.activeMissionId) {
        const pinned = open.find(m => m.id === s.activeMissionId);
        if (pinned) return pinned;
    }
    return open.reduce((best, m) => m.progress(s) > best.progress(s) ? m : best, open[0]);
}

function applyReward(s: CityState, m: Mission) {
    const r = m.reward;
    if (r.money) s.revenue += r.money;
    if (r.researchPoints) s.researchPoints += r.researchPoints;
    if (r.tech && !s.unlockedTech.includes(r.tech)) s.unlockedTech.push(r.tech);
}

/** Complete anything whose progress has reached 1. */
export function missionSystem(s: CityState) {
    for (const m of availableMissions(s)) {
        if (m.progress(s) < 1) continue;
        s.completedMissions.push(m.id);
        applyReward(s, m);

        const ui = (window as any).__GAME_UI__;
        const parts: string[] = [];
        if (m.reward.money) parts.push(`$${m.reward.money.toLocaleString()}`);
        if (m.reward.researchPoints) parts.push(`${m.reward.researchPoints} RP`);
        if (m.reward.tech) parts.push(`${m.reward.tech.toUpperCase()} unlocked`);

        ui?.playSFX?.('success');
        ui?.showNotification?.(`MISSION COMPLETE: ${m.title}`);
        ui?.logFeed?.(
            `<span style="color:#f1c40f;">MISSION COMPLETE — ${m.title}.</span> Reward: ${parts.join(' · ') || 'progress'}`);
    }
}
