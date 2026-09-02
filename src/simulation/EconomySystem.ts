import { IWorld, defineQuery } from 'bitecs';
import { EconomyNode, Position } from '../entities/Components';

export interface GlobalResources {
    compute: number;
    data: number;
    research: number;
    revenue: number;
    revenueRate: number;
    
    totalTokensProduced: number;
    totalTokensDemanded: number;
    tokenMarketPrice: number; 
    
    cityEfficiency: number;
    surgeTimer: number;
    
    // AI DISASTER TRACKING
    glitchCount: number;
    marketVolatility: number;
}

export const globalResources: GlobalResources = {
    compute: 0,
    data: 0,
    research: 0,
    revenue: 25000,   // Enough to buy several plots and buildings to get started
    revenueRate: 0,
    totalTokensProduced: 0,
    totalTokensDemanded: 0,
    tokenMarketPrice: 0.05,
    cityEfficiency: 1.0,
    surgeTimer: 45,
    glitchCount: 0,
    marketVolatility: 1.0
};

// Expose for plain HTML script blocks
(window as any).globalResources = globalResources;

export const economyQuery = defineQuery([EconomyNode]);

export function economySystem(world: any, dt: number) {
    const ents = economyQuery(world);
    
    let cityCompP = 0;
    let cityCompC = 0;
    let cityDataP = 0;
    let cityDataC = 0;
    let cityResP = 0;
    let cityTokenP = 0;
    let cityTokenC = 0;
    let cityMaint = 0;
    let activeGlitches = 0;

    // 1. AGGREGATION & DISASTER CHECK
    for (let i = 0; i < ents.length; i++) {
        const eid = ents[i];
        
        // Age buildings
        EconomyNode.age[eid] += dt;
        const ageMultiplier = 1.0 + (EconomyNode.age[eid] / 3600); 
        
        // AI DISASTER: HALLUCINATION LOGIC
        // Chance to start glitching increases with age and if efficiency is low
        if (EconomyNode.isGlitching[eid] === 0) {
            const glitchChance = (dt * 0.001) * (1.0 + EconomyNode.age[eid]/1000);
            if (Math.random() < glitchChance) {
                EconomyNode.isGlitching[eid] = 1;
                EconomyNode.hallucinationLevel[eid] = 0.5;
            }
        } else {
            activeGlitches++;
            // Hallucinating buildings drain resources but produce nothing useful
            EconomyNode.hallucinationLevel[eid] = Math.min(1.0, EconomyNode.hallucinationLevel[eid] + dt * 0.05);
        }

        const isGlitch = EconomyNode.isGlitching[eid];
        const glitchPenalty = isGlitch ? (1.0 - EconomyNode.hallucinationLevel[eid]) : 1.0;

        cityCompP += EconomyNode.computeProducer[eid];
        cityCompC += EconomyNode.computeConsumer[eid];
        cityDataP += EconomyNode.dataProducer[eid];
        cityDataC += EconomyNode.dataConsumer[eid];
        cityResP += EconomyNode.researchProducer[eid] * glitchPenalty;
        
        cityTokenP += EconomyNode.tokenProducer[eid] * glitchPenalty;
        cityTokenC += EconomyNode.tokenConsumer[eid];
        
        // Glitching buildings cost 2x maintenance due to emergency repairs
        cityMaint += EconomyNode.maintenanceCost[eid] * ageMultiplier * (isGlitch ? 2.0 : 1.0);
    }

    globalResources.glitchCount = activeGlitches;

    // REALISM: Global External Demand
    const globalBaseDemand = 200 + (globalResources.research * 5);
    cityTokenC += globalBaseDemand;

    // 2. EFFICIENCY — resource chain: data feeds compute, compute feeds tokens
    // Data surplus/deficit scales compute production
    const dataSurplus = cityDataP - cityDataC;
    const dataHealth = cityDataC > 0 ? Math.min(1.0, cityDataP / cityDataC) : (cityDataP > 0 ? 1.0 : 0.5);
    // Effective compute = raw compute scaled by data availability
    const effectiveCompP = cityCompP * Math.max(0.1, dataHealth);
    const computeHealth = cityCompC > 0 ? Math.min(1.0, effectiveCompP / cityCompC) : (effectiveCompP > 0 ? 1.0 : 0.5);
    // Token production is further scaled by compute availability
    const effectiveTokenP = cityTokenP * Math.max(0.1, computeHealth);
    const overallEfficiency = computeHealth * 0.7 + dataHealth * 0.3;
    globalResources.cityEfficiency = overallEfficiency;

    // 3. AI TOKEN MARKET (Volatility)
    const demandSupplyRatio = cityTokenC > 0 ? cityTokenC / Math.max(1, cityTokenP) : 1.0;
    
    // Add random market noise
    globalResources.marketVolatility += (Math.random() - 0.5) * dt * 0.2;
    globalResources.marketVolatility = Math.max(0.8, Math.min(1.2, globalResources.marketVolatility));

    let targetPrice = 0.05 * demandSupplyRatio * globalResources.marketVolatility;
    targetPrice = Math.max(0.01, Math.min(0.50, targetPrice)); 
    globalResources.tokenMarketPrice += (targetPrice - globalResources.tokenMarketPrice) * dt * 0.1;

    // 4. SURGE LOGIC
    const wasInSurge = globalResources.surgeTimer > -8 && globalResources.surgeTimer <= 0;
    globalResources.surgeTimer -= dt;
    let surgeMult = 1.0;
    if (globalResources.surgeTimer <= 0) {
        if (globalResources.surgeTimer > -8) {
            surgeMult = 2.5;
            // Announce surge start
            if (!wasInSurge && cityTokenP > 0) {
                (window as any).__GAME_UI__?.playSFX?.('surge');
                (window as any).__GAME_UI__?.logFeed?.('<span style="color:#f1c40f;">⚡ DEMAND SURGE ACTIVE! 2.5x REVENUE!</span>');
            }
        } else {
            globalResources.surgeTimer = 30 + Math.random() * 60;
        }
    }

    // 5. REVENUE — use effective (chain-gated) token production
    const rawIncome = (effectiveTokenP * globalResources.tokenMarketPrice * overallEfficiency * surgeMult);
    const netProfit = rawIncome - cityMaint;

    globalResources.compute = effectiveCompP - cityCompC;
    globalResources.data = dataSurplus;
    globalResources.totalTokensProduced = effectiveTokenP;
    globalResources.totalTokensDemanded = cityTokenC;
    
    globalResources.research += (cityResP * overallEfficiency) * dt;
    
    // ERA PROGRESSION LOGIC
    let currentEra = "Classic ML";
    let eraBonus = 1.0;
    if (globalResources.research >= 10000) { currentEra = "Autonomous Society"; eraBonus = 1.5; }
    else if (globalResources.research >= 5000) { currentEra = "Agentic AI"; eraBonus = 1.3; }
    else if (globalResources.research >= 2000) { currentEra = "Large Models"; eraBonus = 1.2; }
    else if (globalResources.research >= 500) { currentEra = "Deep Learning"; eraBonus = 1.1; }
    
    const districtEl = document.getElementById('current-district');
    if (districtEl) districtEl.innerText = currentEra;

    globalResources.revenue += netProfit * eraBonus * dt;
    globalResources.revenueRate = netProfit * eraBonus;

    return world;
}
