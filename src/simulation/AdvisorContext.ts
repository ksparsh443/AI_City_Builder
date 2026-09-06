import type { CityState } from './state/CityState';
import { primaryMission } from './MissionSystem';
import { eventById } from './EventSystem';
import { gridStatus } from './EnergySystem';
import { trafficStatus } from './TrafficSystem';
import { unmetRequirements } from './Endgame';
import { TECHS, isAvailable } from './ResearchTree';

/**
 * Advisor grounding (Phase 11).
 *
 * The advisor must never invent a number. This builds a structured snapshot of
 * the city and a ranked list of what is actually wrong with it, and the advisor
 * answers strictly from that. Every figure it quotes is read from CityState at
 * the moment of the question.
 */

export interface Bottleneck {
    id: string;
    /** Higher is more urgent. */
    severity: number;
    /** What is wrong, with the real numbers in it. */
    finding: string;
    /** What to do about it. */
    action: string;
}

export interface AdvisorSnapshot {
    money: number;
    moneyRate: number;
    population: number;
    housingCapacity: number;
    jobs: number;
    employmentPct: number;
    happinessPct: number;
    aiAdoptionPct: number;
    data: number;
    compute: number;
    tokensPerSec: number;
    tokenPrice: number;
    energyProduction: number;
    energyConsumption: number;
    gridLoadPct: number;
    gridLabel: string;
    congestionPct: number;
    trafficLabel: string;
    researchPoints: number;
    researchRate: number;
    era: string;
    agentsDeployed: number;
    agentCapacity: number;
    unlockedTechCount: number;
    efficiencyPct: number;
    objective: string | null;
    activeEvent: string | null;
    agiProgressPct: number;
    bottlenecks: Bottleneck[];
}

const pct = (n: number) => Math.round(n * 100);

/**
 * Rank what is holding the city back. Ordering is by severity, and each entry
 * carries the numbers that justify it so the advisor never has to guess.
 */
export function findBottlenecks(s: CityState): Bottleneck[] {
    const out: Bottleneck[] = [];

    if (s.blackout) {
        out.push({ id: 'blackout', severity: 100,
            finding: `The grid is down. Generation is ${Math.round(s.energyProduction)} MW against ${Math.round(s.energyConsumption)} MW of demand.`,
            action: 'Build generation immediately — everything is running at 12% until the grid recovers.' });
    } else if (s.gridLoad > 1) {
        out.push({ id: 'overload', severity: 92,
            finding: `Grid load is ${pct(s.gridLoad)}%. You are drawing ${Math.round(s.energyConsumption)} MW from ${Math.round(s.energyProduction)} MW of generation.`,
            action: 'Add a power plant or solar array before building anything else.' });
    } else if (s.gridLoad > 0.85) {
        out.push({ id: 'strained', severity: 62,
            finding: `Grid load is ${pct(s.gridLoad)}%, inside the strained band, so every building is producing below its rating.`,
            action: 'Add generation now — you have no headroom for the next building.' });
    }

    if (s.housingCapacity > 0 && s.population / s.housingCapacity > 0.93) {
        out.push({ id: 'housing', severity: 80,
            finding: `Population is ${Math.floor(s.population).toLocaleString()} against ${Math.floor(s.housingCapacity).toLocaleString()} homes — the city is full.`,
            action: 'Build residential capacity. Population cannot grow past its housing.' });
    }

    if (s.jobs > 0 && s.workforce < s.jobs * 0.9) {
        const shortfall = Math.floor(s.jobs - s.workforce);
        out.push({ id: 'labour', severity: 74,
            finding: `You are ${shortfall.toLocaleString()} workers short of staffing your buildings, so output is capped at ${pct(s.workforce / s.jobs)}%.`,
            action: 'Grow the population — build housing, then fix whatever is keeping happiness down.' });
    }

    if (s.unemployment > 0.2 && s.population > 1000) {
        out.push({ id: 'unemployment', severity: 55,
            finding: `Unemployment is ${pct(s.unemployment)}%, which is dragging happiness down and pushing people out.`,
            action: 'Build offices or factories — the city has more residents than jobs.' });
    }

    if (s.congestion > 0.45) {
        out.push({ id: 'traffic', severity: 50,
            finding: `Congestion is ${pct(s.congestion)}% — ${Math.round(s.trafficDemand)} trips/min against ${Math.round(s.trafficCapacity)} of capacity, costing ${pct(s.congestion * 0.22)}% of output.`,
            action: 'Research Mass Transit and build a Transit Hub, or deploy Traffic Agents.' });
    }

    if (s.data < 0) {
        out.push({ id: 'data', severity: 70,
            finding: `Data is running a deficit of ${Math.abs(Math.round(s.data))}/s, which is throttling compute below its rating.`,
            action: 'Build a Data Warehouse before another GPU Grid.' });
    }
    if (s.compute < 0) {
        out.push({ id: 'compute', severity: 72,
            finding: `Compute is short by ${Math.abs(Math.round(s.compute))}/s, so your model buildings cannot run at full output.`,
            action: 'Build a GPU Grid, or research Distillation at Scale to cut compute per token.' });
    }

    if (s.happiness < 0.45) {
        out.push({ id: 'happiness', severity: 66,
            finding: `Happiness is ${pct(s.happiness)}%. Below 45% people leave faster than they arrive.`,
            action: 'Fix power, jobs and congestion first — those are the three biggest drags.' });
    }

    if (s.revenueRate < 0) {
        out.push({ id: 'losses', severity: 85,
            finding: `You are losing $${Math.abs(Math.round(s.revenueRate))}/s. Maintenance and civic costs exceed token revenue.`,
            action: 'Upgrade revenue buildings rather than adding more, and clear anything that is glitching.' });
    }

    if (s.glitchCount > 0) {
        out.push({ id: 'glitch', severity: 40 + s.glitchCount * 3,
            finding: `${s.glitchCount} building${s.glitchCount === 1 ? ' is' : 's are'} hallucinating — they produce less and cost double maintenance.`,
            action: 'Research Continuous Red Team, then Alignment Research to stop it permanently.' });
    }

    if (s.agentCapacity > 0 && s.agentsDeployed < s.agentCapacity) {
        out.push({ id: 'agents', severity: 30,
            finding: `${s.agentCapacity - s.agentsDeployed} agent slot(s) are sitting empty.`,
            action: 'Open the AGENTS panel and deploy — idle slots produce nothing.' });
    }

    const affordable = TECHS.filter(t =>
        !s.unlockedTech.includes(t.id) && isAvailable(s, t) && s.researchPoints >= t.cost);
    if (affordable.length) {
        const cheapest = affordable.slice().sort((a, b) => a.cost - b.cost)[0];
        out.push({ id: 'research', severity: 34,
            finding: `You have ${Math.floor(s.researchPoints)} unspent Research Points and can afford ${affordable.length} technolog${affordable.length === 1 ? 'y' : 'ies'} right now.`,
            action: `Cheapest available: ${cheapest.name}.` });
    }

    return out.sort((a, b) => b.severity - a.severity);
}

export function buildSnapshot(s: CityState): AdvisorSnapshot {
    const mission = primaryMission(s);
    const ev = s.activeEventId ? eventById(s.activeEventId) : null;
    return {
        money: s.revenue,
        moneyRate: s.revenueRate,
        population: s.population,
        housingCapacity: s.housingCapacity,
        jobs: s.jobs,
        employmentPct: s.workforce > 0 ? pct(s.employed / s.workforce) : 0,
        happinessPct: pct(s.happiness),
        aiAdoptionPct: pct(s.aiAdoption),
        data: s.data,
        compute: s.compute,
        tokensPerSec: s.totalTokensProduced,
        tokenPrice: s.tokenMarketPrice,
        energyProduction: s.energyProduction,
        energyConsumption: s.energyConsumption,
        gridLoadPct: pct(s.gridLoad),
        gridLabel: gridStatus(s).label,
        congestionPct: pct(s.congestion),
        trafficLabel: trafficStatus(s).label,
        researchPoints: s.researchPoints,
        researchRate: s.researchRate,
        era: s.era,
        agentsDeployed: s.agentsDeployed,
        agentCapacity: s.agentCapacity,
        unlockedTechCount: s.unlockedTech.length,
        efficiencyPct: pct(s.cityEfficiency),
        objective: mission ? mission.objective : null,
        activeEvent: ev ? ev.title : null,
        agiProgressPct: pct(s.agiProgress),
        bottlenecks: findBottlenecks(s),
    };
}

/** Answer one of the advisor's standing questions, strictly from live state. */
export function answerQuestion(s: CityState, question: 'money' | 'build' | 'grow' | 'agi'): string {
    const snap = buildSnapshot(s);
    const top = snap.bottlenecks[0];

    if (question === 'money') {
        if (s.revenueRate >= 0) {
            return `You are not losing money — net is +$${Math.round(s.revenueRate)}/s at ${snap.efficiencyPct}% efficiency. `
                 + (top ? `The bigger issue is this: ${top.finding} ${top.action}` : 'Nothing is limiting you right now.');
        }
        const loss = snap.bottlenecks.find(b => b.id === 'losses');
        return `${loss ? loss.finding : `You are losing $${Math.abs(Math.round(s.revenueRate))}/s.`} `
             + (top && top.id !== 'losses' ? `The root cause is upstream: ${top.finding} ${top.action}` : (loss?.action ?? ''));
    }

    if (question === 'build') {
        if (!top) return `Nothing is bottlenecked. Bank the surplus into research — you have ${Math.floor(s.researchPoints)} RP available.`;
        return `${top.finding} ${top.action}`;
    }

    if (question === 'grow') {
        const growth = snap.bottlenecks.find(b =>
            ['housing', 'happiness', 'labour', 'unemployment', 'blackout', 'overload'].includes(b.id));
        if (growth) return `${growth.finding} ${growth.action}`;
        return `Population is ${Math.floor(s.population).toLocaleString()} against ${Math.floor(s.housingCapacity).toLocaleString()} homes, `
             + `happiness ${snap.happinessPct}%, migration ${s.migrationRate >= 0 ? '+' : ''}${s.migrationRate.toFixed(1)}/s. `
             + 'Nothing is blocking growth — add housing and the people will come.';
    }

    const unmet = unmetRequirements(s);
    if (!unmet.length) return 'Every AGI requirement is met. Build the Core.';
    const worst = unmet
        .map(r => ({ r, ratio: r.current(s) / r.target }))
        .sort((a, b) => a.ratio - b.ratio)[0];
    return `AGI is ${snap.agiProgressPct}% complete. ${unmet.length} requirement(s) outstanding; `
         + `furthest away is ${worst.r.label} at ${worst.r.format(worst.r.current(s))} of ${worst.r.format(worst.r.target)}.`;
}
