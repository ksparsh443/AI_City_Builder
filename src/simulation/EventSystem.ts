import type { CityState } from './state/CityState';
import { techEffects } from './ResearchTree';
import { agentEffects } from './AgentSystem';
import { fleetEffects } from './VehicleFleet';

/**
 * Random events (Phase 9).
 *
 * An event is not a notification — it is a decision with a cost on every
 * branch. Each option states its real consequence, and the consequence is
 * applied to the same state fields the economy reads, so a bad call is visible
 * in the HUD within seconds.
 *
 * Security research and Security Agents reduce hostile event damage, which is
 * what makes that branch worth taking before you need it.
 */

export interface EventOption {
    label: string;
    /** Shown under the button so the trade-off is never hidden. */
    detail: string;
    /** Applied when chosen. Returns a line for the feed. */
    apply: (s: CityState, severity: number) => string;
    /** Cash required. The panel disables the option when it cannot be paid. */
    cost?: (s: CityState) => number;
}

export interface GameEvent {
    id: string;
    title: string;
    /** 'crisis' events are reduced by security; 'market' and 'boon' are not. */
    kind: 'crisis' | 'market' | 'boon';
    icon: string;
    description: string;
    /** Seconds the effect lasts if the player does nothing. */
    duration: number;
    /** Minimum city value before this can fire — keeps the opening calm. */
    minCityValue: number;
    options: EventOption[];
}

/** Reset every multiplier an event may have set. */
function clearEffects(s: CityState) {
    s.eventComputeMult = 1;
    s.eventDataMult = 1;
    s.eventRevenueMult = 1;
    s.eventEnergyMult = 1;
}

export const EVENTS: GameEvent[] = [
    {
        id: 'gpu_shortage', title: 'GPU SHORTAGE', kind: 'crisis', icon: '🔧',
        description: 'Accelerator supply has dried up industry-wide. Compute output is halved until you deal with it.',
        duration: 90, minCityValue: 0,
        options: [
            {
                label: 'BUY AT SPOT PRICE',
                detail: 'Pay through the nose. Compute restored immediately.',
                cost: s => Math.floor(Math.max(8000, s.revenue * 0.18)),
                apply: (s) => { s.eventComputeMult = 1; return 'Bought accelerators at spot price. Compute restored.'; },
            },
            {
                label: 'THROTTLE WORKLOADS',
                detail: 'Ride it out on less compute. Revenue -25% while it lasts.',
                apply: (s, sev) => { s.eventComputeMult = 1 - 0.3 * sev; s.eventRevenueMult = 0.75;
                    return 'Throttled non-critical workloads. Revenue down while supply recovers.'; },
            },
            {
                label: 'FUND DOMESTIC FABS',
                detail: 'Expensive, but pays 250 RP and unlocks Custom Accelerators.',
                cost: () => 45000,
                apply: (s) => { s.researchPoints += 250; s.eventComputeMult = 1;
                    if (!s.unlockedTech.includes('tpu')) s.unlockedTech.push('tpu');
                    return 'Funded domestic fabrication. Custom Accelerators unlocked.'; },
            },
        ],
    },
    {
        id: 'ai_boom', title: 'AI BOOM', kind: 'boon', icon: '📈',
        description: 'Demand for inference has spiked worldwide. Everyone wants what your city makes.',
        duration: 75, minCityValue: 0,
        options: [
            {
                label: 'RAISE PRICES',
                detail: 'Revenue +80% for the boom, but happiness takes a hit.',
                apply: (s) => { s.eventRevenueMult = 1.8; s.happiness -= 0.08;
                    return 'Prices raised. Revenue up sharply; residents noticed.'; },
            },
            {
                label: 'SCALE TO MEET DEMAND',
                detail: 'Revenue +40% and +150 RP from the operational data.',
                apply: (s) => { s.eventRevenueMult = 1.4; s.researchPoints += 150;
                    return 'Scaled to meet demand. Steady upside and a pile of new telemetry.'; },
            },
        ],
    },
    {
        id: 'energy_crisis', title: 'ENERGY CRISIS', kind: 'crisis', icon: '⚡',
        description: 'Fuel prices have tripled and fossil generation is derating. Your grid is about to get tight.',
        duration: 100, minCityValue: 20000,
        options: [
            {
                label: 'PAY THE FUEL BILL',
                detail: 'Keeps generation at full output. Costs 20% of your cash.',
                cost: s => Math.floor(Math.max(5000, s.revenue * 0.2)),
                apply: (s) => { s.eventEnergyMult = 1; return 'Fuel secured. Generation holding.'; },
            },
            {
                label: 'ROLLING BROWNOUTS',
                detail: 'Generation -35%. Expect a load penalty across the city.',
                apply: (s, sev) => { s.eventEnergyMult = 1 - 0.35 * sev;
                    return 'Rolling brownouts scheduled. Watch the grid load.'; },
            },
            {
                label: 'EMERGENCY SOLAR',
                detail: 'Costs $30,000 and grants Grid Engineering research.',
                cost: () => 30000,
                apply: (s) => { s.eventEnergyMult = 1;
                    if (!s.unlockedTech.includes('grid')) s.unlockedTech.push('grid');
                    return 'Emergency renewables commissioned. Grid Engineering unlocked.'; },
            },
        ],
    },
    {
        id: 'cyberattack', title: 'CYBERATTACK', kind: 'crisis', icon: '🛡',
        description: 'A coordinated intrusion is inside your inference stack. Hostiles are moving on an AI facility.',
        duration: 60, minCityValue: 30000,
        options: [
            {
                label: 'DEPLOY SECURITY AGENTS',
                detail: 'Your security research and agents absorb the damage.',
                apply: (s, sev) => {
                    const resist = Math.max(techEffects(s).attackResist, agentEffects(s).attackResist);
                    const loss = Math.floor(s.revenue * 0.12 * sev * (1 - resist));
                    s.revenue -= loss;
                    return `Agents engaged. Losses held to $${loss.toLocaleString()}.`;
                },
            },
            {
                label: 'DEFEND IT YOURSELF',
                detail: 'Hostiles spawn in the city. Fight them off and lose almost nothing.',
                apply: (s) => {
                    (window as any).__RENDERER__?.spawnHostileWave?.(6);
                    s.eventRevenueMult = 0.9;
                    return 'Hostiles inbound. Get out there.';
                },
            },
            {
                label: 'PAY THE RANSOM',
                detail: 'Ends it instantly. Costs 25% of cash and hurts happiness.',
                cost: s => Math.floor(Math.max(4000, s.revenue * 0.25)),
                apply: (s) => { s.happiness -= 0.1; return 'Ransom paid. The city noticed.'; },
            },
        ],
    },
    {
        id: 'market_crash', title: 'MARKET CRASH', kind: 'market', icon: '📉',
        description: 'The token market has fallen through the floor. Revenue is halved until sentiment recovers.',
        duration: 110, minCityValue: 40000,
        options: [
            {
                label: 'RIDE IT OUT',
                detail: 'Revenue -50% for the duration. Costs nothing.',
                apply: (s, sev) => { s.eventRevenueMult = 1 - 0.5 * sev; return 'Holding position through the crash.'; },
            },
            {
                label: 'BUY THE DIP',
                detail: 'Spend 30% of cash now for +120% revenue while it lasts.',
                cost: s => Math.floor(s.revenue * 0.3),
                apply: (s) => { s.eventRevenueMult = 2.2; return 'Bought the dip. If sentiment turns, this pays.'; },
            },
            {
                label: 'PIVOT TO RESEARCH',
                detail: 'Revenue -60%, but banks 200 RP immediately.',
                apply: (s) => { s.eventRevenueMult = 0.4; s.researchPoints += 200;
                    return 'Redirected the org to research while the market is dead.'; },
            },
        ],
    },
    {
        id: 'gov_contract', title: 'GOVERNMENT AI CONTRACT', kind: 'boon', icon: '🏛',
        description: 'A national agency wants your city to run its models. The terms are good; the strings are real.',
        duration: 120, minCityValue: 50000,
        options: [
            {
                label: 'SIGN IT',
                detail: 'Revenue +60% for the term. Compute is committed, so -20% compute.',
                apply: (s) => { s.eventRevenueMult = 1.6; s.eventComputeMult = 0.8;
                    return 'Contract signed. Revenue up, compute committed.'; },
            },
            {
                label: 'DECLINE',
                detail: 'Keep full control of your compute. Happiness +5%.',
                apply: (s) => { s.happiness = Math.min(1, s.happiness + 0.05);
                    return 'Declined. The city keeps its independence.'; },
            },
        ],
    },
    {
        id: 'breakthrough', title: 'RESEARCH BREAKTHROUGH', kind: 'boon', icon: '🔬',
        description: 'One of your labs has produced something nobody expected.',
        duration: 45, minCityValue: 10000,
        options: [
            {
                label: 'PUBLISH IT',
                detail: '+400 RP and +8% happiness. Competitors get it too.',
                apply: (s) => { s.researchPoints += 400; s.happiness = Math.min(1, s.happiness + 0.08);
                    return 'Published. The field moves, and so do you.'; },
            },
            {
                label: 'KEEP IT IN HOUSE',
                detail: '+250 RP and +50% revenue for the window.',
                apply: (s) => { s.researchPoints += 250; s.eventRevenueMult = 1.5;
                    return 'Kept in house. Monetising the edge while it lasts.'; },
            },
        ],
    },
    {
        id: 'data_leak', title: 'DATA LEAK', kind: 'crisis', icon: '💧',
        description: 'A training corpus has walked out of the building. Regulators are asking questions.',
        duration: 80, minCityValue: 25000,
        options: [
            {
                label: 'DISCLOSE IMMEDIATELY',
                detail: 'Costs $20,000 in remediation. Trust recovers.',
                cost: () => 20000,
                apply: (s) => { s.eventDataMult = 1; s.happiness = Math.min(1, s.happiness + 0.04);
                    return 'Disclosed and remediated. Trust largely intact.'; },
            },
            {
                label: 'CONTAIN QUIETLY',
                detail: 'Free, but data output -40% and happiness -12%.',
                apply: (s, sev) => { s.eventDataMult = 1 - 0.4 * sev; s.happiness -= 0.12;
                    return 'Contained quietly. This may not hold.'; },
            },
        ],
    },
    {
        id: 'regulation', title: 'AI REGULATION', kind: 'market', icon: '⚖',
        description: 'New compliance rules land next quarter. Every model in the city needs an audit trail.',
        duration: 130, minCityValue: 60000,
        options: [
            {
                label: 'COMPLY FULLY',
                detail: 'Revenue -20%, happiness +10%, and 180 RP of alignment work.',
                apply: (s) => { s.eventRevenueMult = 0.8; s.happiness = Math.min(1, s.happiness + 0.1);
                    s.researchPoints += 180; return 'Full compliance programme underway.'; },
            },
            {
                label: 'LOBBY AGAINST IT',
                detail: 'Costs $60,000. No production penalty, but happiness -10%.',
                cost: () => 60000,
                apply: (s) => { s.happiness -= 0.1; return 'Lobbying campaign funded. Rules softened.'; },
            },
            {
                label: 'IGNORE IT',
                detail: 'Free now. Fines land later: revenue -45%.',
                apply: (s, sev) => { s.eventRevenueMult = 1 - 0.45 * sev;
                    return 'Ignoring the deadline. Expect fines.'; },
            },
        ],
    },
    {
        id: 'investment', title: 'INVESTMENT OFFER', kind: 'boon', icon: '💼',
        description: 'A sovereign fund wants a position in the city.',
        duration: 40, minCityValue: 80000,
        options: [
            {
                label: 'TAKE THE MONEY',
                detail: 'Immediate cash equal to 60% of your current funds.',
                apply: (s) => { const amount = Math.floor(s.revenue * 0.6); s.revenue += amount;
                    return `Investment accepted: $${amount.toLocaleString()}.`; },
            },
            {
                label: 'STAY INDEPENDENT',
                detail: '+300 RP from the diligence process, and happiness +6%.',
                apply: (s) => { s.researchPoints += 300; s.happiness = Math.min(1, s.happiness + 0.06);
                    return 'Declined. The diligence pack was educational.'; },
            },
        ],
    },
    {
        id: 'infra_failure', title: 'INFRASTRUCTURE FAILURE', kind: 'crisis', icon: '🚧',
        description: 'A trunk line has failed under the industrial district. Traffic and power are both affected.',
        duration: 70, minCityValue: 35000,
        options: [
            {
                label: 'EMERGENCY REPAIR',
                detail: 'Costs $25,000, fixes it now.',
                cost: () => 25000,
                apply: (s) => { s.eventEnergyMult = 1; return 'Crews dispatched. Service restored.'; },
            },
            {
                label: 'REROUTE AROUND IT',
                detail: 'Free. Generation -25% and congestion rises until repaired.',
                apply: (s, sev) => { s.eventEnergyMult = 1 - 0.25 * sev;
                    s.congestion = Math.min(1, s.congestion + 0.25);
                    return 'Rerouted around the fault. Expect delays.'; },
            },
        ],
    },
];

export function eventById(id: string): GameEvent | undefined {
    return EVENTS.find(e => e.id === id);
}

/** Severity 0.25..1, scaled down by security research and agents for crises. */
export function severityFor(s: CityState, ev: GameEvent): number {
    if (ev.kind !== 'crisis') return 1;
    // Security research and Security Agents do not stack with each other — the
    // stronger of the two applies — but emergency drones stack on top, so the
    // civic fleet is a genuinely different lever from the security branch.
    const guarded = Math.max(techEffects(s).attackResist, agentEffects(s).attackResist);
    const resist = 1 - (1 - guarded) * (1 - fleetEffects(s).crisisResist);
    return Math.max(0.2, 1 - resist);
}

/** Fire a specific event immediately. */
export function triggerEvent(s: CityState, id: string) {
    const ev = eventById(id);
    if (!ev) return;
    clearEffects(s);
    s.activeEventId = ev.id;
    s.eventTimer = ev.duration;

    // The do-nothing penalty applies until the player picks an option, so
    // ignoring the panel is itself a choice with a cost.
    const sev = severityFor(s, ev);
    if (ev.kind === 'crisis' || ev.kind === 'market') {
        if (ev.id === 'gpu_shortage')  s.eventComputeMult = 1 - 0.5 * sev;
        if (ev.id === 'energy_crisis') s.eventEnergyMult  = 1 - 0.3 * sev;
        if (ev.id === 'data_leak')     s.eventDataMult    = 1 - 0.25 * sev;
        if (ev.id === 'market_crash')  s.eventRevenueMult = 1 - 0.5 * sev;
        if (ev.id === 'infra_failure') s.eventEnergyMult  = 1 - 0.15 * sev;
    }

    (window as any).__GAME_UI__?.playSFX?.(ev.kind === 'boon' ? 'success' : 'error');
    (window as any).__GAME_UI__?.logFeed?.(
        `<span style="color:#9b59b6;">EVENT — ${ev.title}.</span> ${ev.description}`);
    (window as any).__EVENT_PANEL__?.open?.(ev, sev);
}

/**
 * Apply a chosen option. Returns a reason string when it is unaffordable, so
 * the panel can explain rather than silently ignoring the click.
 */
export function chooseOption(s: CityState, eventId: string, optionIndex: number): string | null {
    const ev = eventById(eventId);
    if (!ev) return 'Event no longer active';
    const opt = ev.options[optionIndex];
    if (!opt) return 'Unknown option';

    // `cost > s.revenue` alone rejected free options whenever the city was in
    // the red, because 0 is greater than a negative balance.
    const cost = opt.cost?.(s) ?? 0;
    if (cost > 0 && cost > s.revenue) return `Need $${cost.toLocaleString()}`;
    if (cost > 0) s.revenue -= cost;

    const line = opt.apply(s, severityFor(s, ev));
    (window as any).__GAME_UI__?.logFeed?.(
        `<span style="color:#9b59b6;">${ev.title}:</span> ${line}`);
    return null;
}

export function eventSystem(s: CityState, dt: number) {
    if (s.activeEventId) {
        s.eventTimer -= dt;
        if (s.eventTimer <= 0) {
            const ev = eventById(s.activeEventId);
            clearEffects(s);
            s.activeEventId = null;
            // A longer gap after a big event, so the city gets to breathe.
            s.eventCooldown = 110 + Math.random() * 140;
            (window as any).__EVENT_PANEL__?.close?.();
            if (ev) {
                (window as any).__GAME_UI__?.logFeed?.(
                    `<span style="color:#7f8c8d;">${ev.title} has passed.</span>`);
            }
        }
        return;
    }

    s.eventCooldown -= dt;
    if (s.eventCooldown > 0) return;

    const candidates = EVENTS.filter(e => s.cityValue >= e.minCityValue);
    if (!candidates.length) { s.eventCooldown = 60; return; }
    triggerEvent(s, candidates[Math.floor(Math.random() * candidates.length)].id);
}
