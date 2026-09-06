import { Panel } from './PanelShell';
import { globalResources } from '../../simulation/EconomySystem';
import { TECHS, TECH_BRANCHES, isAvailable, research, techById } from '../../simulation/ResearchTree';
import { modifiersFor } from '../../simulation/Archetypes';

/** Technology tree browser (Phase 7). */
export class ResearchPanel extends Panel {
    constructor() {
        super({ id: 'research-panel', title: 'RESEARCH', hotkey: 'Digit7', width: 'min(1100px, 94vw)' });
        // Delegated so the buttons survive every rebuild.
        this.body.addEventListener('click', (e) => {
            const btn = (e.target as HTMLElement).closest('[data-tech]') as HTMLElement | null;
            if (!btn) return;
            const err = research(globalResources, btn.dataset.tech!);
            const ui = (window as any).__GAME_UI__;
            if (err) ui?.showNotification(err, true);
            else {
                const t = techById(btn.dataset.tech!);
                ui?.playSFX('upgrade');
                ui?.showNotification(`RESEARCHED: ${t?.name ?? ''}`);
                ui?.logFeed(`<span style="color:#00ffaa;">RESEARCH COMPLETE — ${t?.name}.</span> ${t?.effect}`);
            }
            this.refresh();
        });
    }

    public refresh() {
        const s = globalResources;
        const discount = modifiersFor(s).techCostMult;
        this.setSubtitle(
            `${Math.floor(s.researchPoints).toLocaleString()} RP AVAILABLE · ` +
            `+${s.researchRate.toFixed(1)}/s · ${s.unlockedTech.length}/${TECHS.length} UNLOCKED`);

        this.body.innerHTML = TECH_BRANCHES.map(branch => {
            const techs = TECHS.filter(t => t.branch === branch.id);
            if (!techs.length) return '';
            const nodes = techs.map(t => {
                const owned = s.unlockedTech.includes(t.id);
                const open = isAvailable(s, t);
                const cost = Math.ceil(t.cost * discount);
                const affordable = s.researchPoints >= cost;
                const cls = owned ? 'owned' : !open ? 'locked' : affordable ? 'ready' : 'poor';
                const needs = t.requires
                    .filter(r => !s.unlockedTech.includes(r))
                    .map(r => techById(r)?.name ?? r);
                return `
                    <div class="tech-node ${cls}" ${owned || !open ? '' : `data-tech="${t.id}"`}>
                        <div class="tech-name">${t.name}</div>
                        <div class="tech-desc">${t.description}</div>
                        <div class="tech-effect">${t.effect}</div>
                        <div class="tech-foot">
                            ${owned ? '<span class="tech-owned">RESEARCHED</span>'
                                : needs.length ? `<span class="tech-need">Needs: ${needs.join(', ')}</span>`
                                : `<span class="tech-cost">${cost} RP</span>`}
                        </div>
                    </div>`;
            }).join('');
            return `
                <div class="tech-branch">
                    <div class="tech-branch-head" style="color:${branch.color}; border-color:${branch.color};">
                        ${branch.name}
                    </div>
                    <div class="tech-row">${nodes}</div>
                </div>`;
        }).join('');
    }
}
