import { defineQuery } from 'bitecs';
import { EconomyNode } from '../entities/Components';
import { cityState, type CityState } from './state/CityState';
import { populationSystem, staffingFactor, type PopulationInputs } from './PopulationSystem';
import { energySystem, type EnergyInputs } from './EnergySystem';
import { trafficSystem, trafficFactor, type TrafficInputs } from './TrafficSystem';
import { agentEffects, agentSystem, agentUpkeep } from './AgentSystem';
import { techEffects } from './ResearchTree';
import { modifiersFor, updateMayorSpec } from './Archetypes';
import { fleetEffects } from './VehicleFleet';
import { furnitureEffects } from './Interiors';

/**
 * The city tick.
 *
 * Order matters and is deliberate:
 *   1. aggregate what the buildings offer this frame
 *   2. energy, because the power factor gates everything downstream
 *   3. traffic and population, which gate labour
 *   4. the AI resource chain (data -> compute -> tokens)
 *   5. money, research and progression
 *
 * Every multiplier that lands on production is sourced from a system the
 * player can see and act on: the grid, the roads, the workforce, the tech tree,
 * the deployed agents, the archetype, and any running event.
 */

/**
 * Backwards-compatible alias. This is the *same object* as `cityState`, not a
 * copy — every existing `globalResources.revenue` read site keeps working while
 * the new systems write to the same fields.
 */
export const globalResources: CityState = cityState;
export type { CityState as GlobalResources } from './state/CityState';

// Expose for plain HTML script blocks (the garage reads this).
(window as any).globalResources = globalResources;

export const economyQuery = defineQuery([EconomyNode]);

/** Aggregates rebuilt each tick from the building entities. */
interface CityAggregate {
    compP: number; compC: number;
    dataP: number; dataC: number;
    resP: number;
    tokenP: number; tokenC: number;
    maintenance: number;
    energyP: number; energyC: number;
    solarP: number; renewableP: number; dirtyP: number;
    jobs: number; housing: number;
    trips: number; roadCapacity: number;
    agentSlots: number;
    glitches: number;
    /** Standing capital, used for city value. */
    assetValue: number;
}

function aggregate(world: any, dt: number, hallucinationMult: number): CityAggregate {
    const ents = economyQuery(world);
    const a: CityAggregate = {
        compP: 0, compC: 0, dataP: 0, dataC: 0, resP: 0,
        tokenP: 0, tokenC: 0, maintenance: 0,
        energyP: 0, energyC: 0, solarP: 0, renewableP: 0, dirtyP: 0,
        jobs: 0, housing: 0, trips: 0, roadCapacity: 0, agentSlots: 0,
        glitches: 0, assetValue: 0,
    };

    for (let i = 0; i < ents.length; i++) {
        const eid = ents[i];

        // Construction: a building contributes nothing until it is finished.
        if (EconomyNode.online[eid] === 0) {
            EconomyNode.buildTimer[eid] -= dt;
            if (EconomyNode.buildTimer[eid] <= 0) EconomyNode.online[eid] = 1;
            else continue;
        }

        EconomyNode.age[eid] += dt;
        const ageMultiplier = 1.0 + EconomyNode.age[eid] / 3600;

        // ── Hallucination ────────────────────────────────────────────
        // Only buildings that actually run models can hallucinate. Without this
        // the ordinary city blocks rolled for glitches too, which produced
        // hundreds of phantom failures and drowned out the real diagnosis.
        const runsModels = EconomyNode.tokenProducer[eid] > 0
            || EconomyNode.computeProducer[eid] > 0
            || EconomyNode.dataProducer[eid] > 0
            || EconomyNode.researchProducer[eid] > 0;

        if (!runsModels) {
            EconomyNode.isGlitching[eid] = 0;
        } else if (hallucinationMult <= 0) {
            EconomyNode.isGlitching[eid] = 0;
            EconomyNode.hallucinationLevel[eid] = 0;
        } else if (EconomyNode.isGlitching[eid] === 0) {
            const chance = dt * 0.001 * (1 + EconomyNode.age[eid] / 1000) * hallucinationMult;
            if (Math.random() < chance) {
                EconomyNode.isGlitching[eid] = 1;
                EconomyNode.hallucinationLevel[eid] = 0.5;
            }
        } else {
            a.glitches++;
            EconomyNode.hallucinationLevel[eid] =
                Math.min(1, EconomyNode.hallucinationLevel[eid] + dt * 0.05);
        }

        const glitched = EconomyNode.isGlitching[eid] === 1;
        const penalty = glitched ? 1 - EconomyNode.hallucinationLevel[eid] : 1;

        a.compP += EconomyNode.computeProducer[eid] * penalty;
        a.compC += EconomyNode.computeConsumer[eid];
        a.dataP += EconomyNode.dataProducer[eid] * penalty;
        a.dataC += EconomyNode.dataConsumer[eid];
        a.resP  += EconomyNode.researchProducer[eid] * penalty;
        a.tokenP += EconomyNode.tokenProducer[eid] * penalty;
        a.tokenC += EconomyNode.tokenConsumer[eid];
        a.maintenance += EconomyNode.maintenanceCost[eid] * ageMultiplier * (glitched ? 2 : 1);

        const gen = EconomyNode.energyProducer[eid];
        a.energyP += gen;
        a.energyC += EconomyNode.energyConsumer[eid];
        if (gen > 0) {
            if (EconomyNode.isRenewable[eid] === 1) {
                a.renewableP += gen;
                // `efficiency` is set to 1 by the spawner for sun-following
                // generation, which is the only kind that stops at night.
                if (EconomyNode.efficiency[eid] === 1) a.solarP += gen;
            } else {
                a.dirtyP += gen;
            }
        }

        a.jobs += EconomyNode.jobs[eid];
        a.housing += EconomyNode.housing[eid];
        a.trips += EconomyNode.traffic[eid];
        a.roadCapacity += EconomyNode.roadCapacity[eid];
        a.agentSlots += EconomyNode.agentSlots[eid];
        a.assetValue += EconomyNode.maintenanceCost[eid] * 40;
    }
    return a;
}

export function economySystem(world: any, dt: number) {
    const s = cityState;
    s.elapsed += dt;

    const tech = techEffects(s);
    const arch = modifiersFor(s);
    const agents = agentEffects(s);
    const fleet = fleetEffects(s);
    const decor = furnitureEffects(s);
    const agentPower = tech.agentPower;

    // Agent multipliers scale with agent research, so investing in the AGENTS
    // branch makes every deployed agent worth more.
    const boost = (m: number) => 1 + (m - 1) * agentPower;

    const a = aggregate(world, dt, tech.hallucinationMult);
    s.glitchCount = a.glitches;

    // ── 1. Energy ────────────────────────────────────────────────────
    const upkeep = agentUpkeep(s);
    const cleanGen = (a.renewableP) * tech.generationMult * arch.renewableMult;
    const dirtyGen = a.dirtyP * tech.generationMult * arch.fossilMult;
    const energyInputs: EnergyInputs = {
        generation: cleanGen + dirtyGen,
        solarGeneration: a.solarP * tech.generationMult * arch.renewableMult,
        renewableGeneration: cleanGen,
        buildingDraw: a.energyC * tech.energyDrawMult * arch.energyDrawMult * agents.energyMult,
        agentDraw: upkeep.energy + fleet.energyDraw,
        daylight: currentDaylight(tech.solarNightRetention),
    };
    energySystem(s, energyInputs, dt);
    const power = s.powerFactor;

    // ── 2. Population ────────────────────────────────────────────────
    // Population resolves before traffic because a workplace only generates
    // commuter trips for the jobs it can actually staff. Congestion is read
    // from the previous tick, which is a one-frame lag nobody can see.
    const popInputs: PopulationInputs = {
        housingCapacity: a.housing,
        jobs: a.jobs * tech.jobsNeededMult,
        powerFactor: power,
        congestion: s.congestion,
        serviceAgents: agents.serviceAgents * agentPower,
        glitchCount: a.glitches,
        dirtyGeneration: a.dirtyP,
        totalGeneration: Math.max(1, a.energyP),
    };
    populationSystem(s, popInputs, dt);
    s.happiness = Math.min(1, s.happiness + fleet.happinessBonus * dt);
    if (arch.happinessCap < 1) s.happiness = Math.min(s.happiness, arch.happinessCap);

    // ── 3. Traffic ───────────────────────────────────────────────────
    // A building's `traffic` figure is its trip rate at full staffing. An
    // empty office produces no commuters, which is why housing carries a zero
    // rating: its residents are already counted per capita by TrafficSystem.
    const occupancy = s.jobs > 0 ? Math.min(1, s.workforce / s.jobs) : 0;
    const trafficInputs: TrafficInputs = {
        buildingTrips: a.trips * tech.trafficMult * occupancy - fleet.trafficRelief,
        extraCapacity: a.roadCapacity * tech.roadCapacityMult + fleet.roadCapacity,
        trafficAgents: agents.trafficAgents * agentPower,
        autonomousRouting: s.unlockedTech.includes('autodrive'),
    };
    trafficSystem(s, trafficInputs, dt);
    const traffic = trafficFactor(s);

    // ── 4. AI resource chain ─────────────────────────────────────────
    // Every stage is gated by the same three city-wide factors, so a blackout,
    // a gridlock or a labour shortage is felt everywhere at once.
    // Understaffing is a penalty, not a cliff: a half-staffed city still runs
    // at half output rather than grinding to nothing. AI adoption closes the
    // gap, which is how an autonomous city escapes needing people at all.
    const staffed = staffingFactor(s) * (arch.jobOutputMult + (1 - arch.jobOutputMult) * s.aiAdoption);
    const staffing = 0.5 + 0.5 * Math.min(1, staffed + s.aiAdoption * 0.5);

    // Applied ONCE, at the end. Folding it into each stage multiplied the same
    // penalty three times over and made the opening minutes unwinnable.
    const cityFactor = power * traffic * staffing;

    const dataP = a.dataP * tech.dataMult * s.eventDataMult;
    const dataHealth = a.dataC > 0
        ? Math.min(1, dataP / a.dataC)
        : (dataP > 0 ? 1 : 0.5);

    const compP = a.compP * tech.computeMult * arch.computeMult * s.eventComputeMult * decor.computeMult
                * Math.max(0.25, dataHealth);
    const compNeed = a.compC * tech.computePerTokenMult;
    const computeHealth = compNeed > 0
        ? Math.min(1, compP / compNeed)
        : (compP > 0 ? 1 : 0.5);

    const tokenP = a.tokenP * tech.tokenMult * boost(agents.tokenMult) * decor.tokenMult
                 * cityFactor * Math.max(0.25, computeHealth);

    s.cityEfficiency = computeHealth * 0.5 + dataHealth * 0.25 + power * 0.15 + traffic * 0.1;
    s.compute = (compP - compNeed) * cityFactor;
    s.data = (dataP - a.dataC) * cityFactor;
    s.totalTokensProduced = tokenP;

    // ── 5. Market ────────────────────────────────────────────────────
    const externalDemand = 200 + s.research * 5 + s.population * 0.4;
    const demand = a.tokenC + externalDemand;
    s.totalTokensDemanded = demand;

    s.marketVolatility += (Math.random() - 0.5) * dt * 0.2;
    s.marketVolatility = Math.max(0.8, Math.min(1.2, s.marketVolatility));
    const ratio = demand / Math.max(1, tokenP);
    const targetPrice = Math.max(0.01, Math.min(0.5, 0.05 * ratio * s.marketVolatility));
    s.tokenMarketPrice += (targetPrice - s.tokenMarketPrice) * dt * 0.1;

    // ── 6. Surge ─────────────────────────────────────────────────────
    const wasInSurge = s.surgeTimer > -8 && s.surgeTimer <= 0;
    s.surgeTimer -= dt;
    let surge = 1;
    if (s.surgeTimer <= 0) {
        if (s.surgeTimer > -8) {
            surge = 2.5;
            if (!wasInSurge && tokenP > 0) {
                (window as any).__GAME_UI__?.playSFX?.('surge');
                (window as any).__GAME_UI__?.logFeed?.(
                    '<span style="color:#f1c40f;">DEMAND SURGE ACTIVE — 2.5x REVENUE</span>');
            }
        } else {
            s.surgeTimer = 30 + Math.random() * 60;
        }
    }

    // ── 7. Money ─────────────────────────────────────────────────────
    // Residents pay tax, scaled by how well the city is run. This is the income
    // floor that keeps infrastructure affordable before the AI chain is built.
    const taxBase = s.population * 0.012 * (0.4 + s.happiness * 0.6);
    const income = (tokenP * s.tokenMarketPrice * surge + taxBase)
                 * boost(agents.revenueMult) * arch.revenueMult * s.eventRevenueMult
                 * fleet.revenueMult * decor.revenueMult;
    // Homes and roads cost money to run whether or not they earn any.
    const civicCost = s.population * 0.0012 + a.maintenance;
    const net = income - civicCost;

    // ── 8. Research ──────────────────────────────────────────────────
    s.researchRate = a.resP * tech.researchMult * arch.researchMult * decor.researchMult
                   * boost(agents.researchMult) * cityFactor;
    s.research += s.researchRate * dt;
    s.researchPoints += s.researchRate * dt;

    // ── 9. Era ───────────────────────────────────────────────────────
    const era = eraFor(s.research);
    s.era = era.name;
    s.eraBonus = era.bonus;

    s.revenue += net * s.eraBonus * dt;
    s.revenueRate = net * s.eraBonus;

    // ── 10. Derived totals ───────────────────────────────────────────
    s.agentCapacity = Math.floor(
        (a.agentSlots + tech.agentSlotBonus * countAgentHubs(a)) * arch.agentSlotMult);
    agentSystem(s);
    s.cityValue = a.assetValue + s.revenue + s.population * 12;
    s.xp = Math.floor(s.research + s.cityValue / 1000 + s.population / 50);
    updateMayorSpec(s);

    const districtEl = document.getElementById('current-district');
    if (districtEl) districtEl.innerText = s.era;

    return world;
}

/** Agent-slot research is per hub, so it needs a hub count rather than a total. */
function countAgentHubs(a: CityAggregate): number {
    return a.agentSlots > 0 ? Math.max(1, Math.round(a.agentSlots / 25)) : 0;
}

function eraFor(research: number): { name: string; bonus: number } {
    if (research >= 10000) return { name: 'Autonomous Society', bonus: 1.5 };
    if (research >= 5000)  return { name: 'Agentic AI', bonus: 1.3 };
    if (research >= 2000)  return { name: 'Large Models', bonus: 1.2 };
    if (research >= 500)   return { name: 'Deep Learning', bonus: 1.1 };
    return { name: 'Classic ML', bonus: 1.0 };
}

/**
 * Sun strength, 0..1, read off the renderer's clock. Grid storage puts a floor
 * under it so a solar city with batteries does not go dark at 18:30.
 */
function currentDaylight(nightRetention: number): number {
    const hour = (window as any).__RENDERER__?.timeOfDay ?? 12;
    // Sun is up 6:00-18:00, peaking at noon.
    const t = (hour - 6) / 12;
    const raw = t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI);
    return Math.max(nightRetention, raw);
}
