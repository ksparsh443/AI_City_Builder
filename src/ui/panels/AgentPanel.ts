import { Panel } from './PanelShell';
import { globalResources } from '../../simulation/EconomySystem';
import {
    AGENT_SPECS, deployAgent, deployedCount, recallAgent, agentUpkeep,
} from '../../simulation/AgentSystem';
import { modifiersFor } from '../../simulation/Archetypes';

/** Deploy and recall AI agents (Phase 10). */
export class AgentPanel extends Panel {
    constructor() {
        super({ id: 'agent-panel', title: 'AI AGENTS', hotkey: 'Digit8', width: 'min(940px, 94vw)' });
        this.body.addEventListener('click', (e) => {
            const el = (e.target as HTMLElement).closest('[data-agent]') as HTMLElement | null;
            if (!el) return;
            const id = el.dataset.agent!;
            const ui = (window as any).__GAME_UI__;
            const err = el.dataset.action === 'recall'
                ? recallAgent(globalResources, id)
                : deployAgent(globalResources, id);
            if (err) ui?.showNotification(err, true);
            else {
                ui?.playSFX(el.dataset.action === 'recall' ? 'error' : 'purchase');
                ui?.logFeed(el.dataset.action === 'recall'
                    ? `AGENT RECALLED: ${id.toUpperCase()}`
                    : `AGENT DEPLOYED: ${id.toUpperCase()}`);
            }
            this.refresh();
        });
    }

    public refresh() {
        const s = globalResources;
        const upkeep = agentUpkeep(s);
        const costMult = modifiersFor(s).agentCostMult;
        this.setSubtitle(
            `${s.agentsDeployed} / ${s.agentCapacity} SLOTS USED · ` +
            `DRAW ${Math.round(upkeep.compute)} COMPUTE · ${Math.round(upkeep.energy)} MW`);

        if (s.agentCapacity === 0) {
            this.body.innerHTML =
                `<div class="gp-empty">No agent slots. Build an <b>AGENT COMMAND</b> to host agents,
                 or research <b>Tool Use</b> to add slots to the hubs you already have.</div>`;
            return;
        }

        this.body.innerHTML = `<div class="agent-grid">` + AGENT_SPECS.map(spec => {
            const n = deployedCount(s, spec.id);
            const locked = spec.requiresTech && !s.unlockedTech.includes(spec.requiresTech);
            const cost = Math.floor(spec.cost * costMult);
            const full = s.agentsDeployed >= s.agentCapacity;
            return `
                <div class="agent-card ${locked ? 'locked' : ''}">
                    <div class="agent-top">
                        <span class="agent-icon">${spec.icon}</span>
                        <span class="agent-name">${spec.name}</span>
                        <span class="agent-count">${n}</span>
                    </div>
                    <div class="agent-desc">${spec.description}</div>
                    <div class="agent-effect">${spec.effect}</div>
                    <div class="agent-upkeep">$${cost.toLocaleString()} · ${spec.computeC} compute/s · ${spec.energyC} MW</div>
                    ${locked
                        ? `<div class="agent-locked">Requires ${spec.requiresTech!.toUpperCase()} research</div>`
                        : `<div class="agent-actions">
                             <button class="agent-btn deploy ${full ? 'disabled' : ''}" data-agent="${spec.id}" data-action="deploy">DEPLOY</button>
                             <button class="agent-btn recall ${n ? '' : 'disabled'}" data-agent="${spec.id}" data-action="recall">RECALL</button>
                           </div>`}
                </div>`;
        }).join('') + `</div>`;
    }
}
