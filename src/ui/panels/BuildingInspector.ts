import { EconomyNode, Renderable, Position } from '../../entities/Components';
import { BuildingConfigs, BuildingType, upgradeCost, outputAtLevel } from '../../buildings/BuildingTypes';
import { globalResources } from '../../simulation/EconomySystem';

/**
 * Building inspector (Phase 13).
 *
 * Clicking a building used to show its name, token rate and level. It now shows
 * the full input-output table, its share of the city's grid, its staffing, and
 * what the next upgrade actually costs and buys.
 */
export class BuildingInspector {
    private root: HTMLDivElement;
    private eid: number | null = null;

    constructor() {
        this.root = document.createElement('div');
        this.root.id = 'building-inspector';
        this.root.style.display = 'none';
        document.body.appendChild(this.root);

        this.root.addEventListener('click', (e) => {
            const t = e.target as HTMLElement;
            if (t.closest('#bi-close')) { this.clear(); return; }
            if (t.closest('#bi-upgrade') && this.eid !== null) {
                (window as any).__GAME_ENGINE__?.upgradeEntity(this.eid);
                this.refresh();
            }
        });
    }

    public select(eid: number | null) {
        this.eid = eid;
        this.refresh();
    }

    public clear() {
        this.eid = null;
        this.root.style.display = 'none';
        const ge = (window as any).__GAME_ENGINE__;
        if (ge) ge.selectedEntity = null;
    }

    public refresh() {
        if (this.eid === null) { this.root.style.display = 'none'; return; }
        const eid = this.eid;
        const type = Renderable.type[eid] as BuildingType;
        const c = BuildingConfigs[type];
        if (!c) { this.root.style.display = 'none'; return; }

        const level = EconomyNode.level[eid] || 1;
        const online = EconomyNode.online[eid] === 1;
        const glitching = EconomyNode.isGlitching[eid] === 1;
        const s = globalResources;

        const draw = EconomyNode.energyConsumer[eid];
        const gen = EconomyNode.energyProducer[eid];
        const gridShare = s.energyConsumption > 0 ? (draw / s.energyConsumption) * 100 : 0;
        const staffed = s.jobs > 0 ? Math.min(1, s.workforce / s.jobs) : 1;

        const io = (label: string, value: number, unit: string, good: boolean) =>
            value ? `<div class="bi-io"><span>${label}</span><span class="${good ? 'pos' : 'neg'}">${fmt(value)} ${unit}</span></div>` : '';

        const atMax = level >= c.maxLevel;
        const cost = upgradeCost(c.cost, level);

        this.root.innerHTML = `
            <div class="bi-head">
                <div>
                    <div class="bi-name">${c.name.toUpperCase()}</div>
                    <div class="bi-level">LEVEL ${level} / ${c.maxLevel}${glitching ? ' · HALLUCINATING' : ''}</div>
                </div>
                <button id="bi-close" type="button">×</button>
            </div>

            ${online ? '' : `<div class="bi-status building">UNDER CONSTRUCTION — ${Math.ceil(EconomyNode.buildTimer[eid])}s</div>`}
            ${glitching ? `<div class="bi-status glitch">Producing ${Math.round((1 - EconomyNode.hallucinationLevel[eid]) * 100)}% and costing double maintenance.</div>` : ''}

            <div class="bi-section">OUTPUTS</div>
            ${io('Tokens', EconomyNode.tokenProducer[eid], '/s', true)}
            ${io('Compute', EconomyNode.computeProducer[eid], '/s', true)}
            ${io('Data', EconomyNode.dataProducer[eid], '/s', true)}
            ${io('Research', EconomyNode.researchProducer[eid], '/s', true)}
            ${io('Generation', gen, 'MW', true)}
            ${io('Housing', EconomyNode.housing[eid], 'residents', true)}
            ${io('Agent slots', EconomyNode.agentSlots[eid], '', true)}
            ${io('Road capacity', EconomyNode.roadCapacity[eid], '', true)}

            <div class="bi-section">INPUTS</div>
            ${io('Compute', EconomyNode.computeConsumer[eid], '/s', false)}
            ${io('Data', EconomyNode.dataConsumer[eid], '/s', false)}
            ${io('Tokens', EconomyNode.tokenConsumer[eid], '/s', false)}
            ${io('Energy', draw, `MW (${gridShare.toFixed(1)}% of city)`, false)}
            ${io('Maintenance', EconomyNode.maintenanceCost[eid], '$/s', false)}

            <div class="bi-section">WORKFORCE</div>
            <div class="bi-io"><span>Jobs</span><span>${fmt(EconomyNode.jobs[eid])}</span></div>
            <div class="bi-io"><span>City staffing</span>
                <span class="${staffed > 0.9 ? 'pos' : 'neg'}">${Math.round(staffed * 100)}%</span></div>
            <div class="bi-io"><span>Traffic generated</span><span>${fmt(EconomyNode.traffic[eid])}/min</span></div>

            <div class="bi-section">UPGRADE</div>
            ${atMax
                ? '<div class="bi-max">Maximum level reached.</div>'
                : `<div class="bi-upgrade-note">
                     Level ${level + 1}: output x${(outputAtLevel(level + 1) / outputAtLevel(level)).toFixed(2)},
                     draw and upkeep x1.55.
                   </div>
                   <button id="bi-upgrade" class="bi-upgrade ${globalResources.revenue >= cost ? '' : 'disabled'}">
                     UPGRADE — $${cost.toLocaleString()}
                   </button>`}
        `;
        this.root.style.display = 'block';
    }
}

function fmt(n: number): string {
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return (Math.round(n * 10) / 10).toString();
}
