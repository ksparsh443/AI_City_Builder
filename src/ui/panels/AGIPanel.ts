import { Panel } from './PanelShell';
import { globalResources } from '../../simulation/EconomySystem';
import { AGI_REQUIREMENTS, startNewGamePlus } from '../../simulation/Endgame';

/** AGI progress and the New Game+ handoff (Phase 19). */
export class AGIPanel extends Panel {
    constructor() {
        super({ id: 'agi-panel', title: 'AGI PROGRAMME', hotkey: 'Digit0', width: 'min(720px, 94vw)' });
        (window as any).__AGI_PANEL__ = this;
        this.body.addEventListener('click', (e) => {
            if (!(e.target as HTMLElement).closest('#agi-ngplus')) return;
            startNewGamePlus(globalResources);
            this.refresh();
        });
    }

    public showVictory() { this.show(); }

    public refresh() {
        const s = globalResources;
        this.setSubtitle(s.agiAchieved
            ? 'AGI ACHIEVED'
            : `${Math.round(s.agiProgress * 100)}% COMPLETE`);

        const rows = AGI_REQUIREMENTS.map(r => {
            const cur = r.current(s);
            const p = Math.min(1, cur / r.target);
            return `
                <div class="agi-row ${p >= 1 ? 'met' : ''}">
                    <div class="agi-label">${r.label}</div>
                    <div class="agi-bar"><div class="agi-fill" style="width:${Math.round(p * 100)}%"></div></div>
                    <div class="agi-val">${r.format(cur)} / ${r.format(r.target)}</div>
                </div>`;
        }).join('');

        this.body.innerHTML = `
            <div class="agi-intro">
                The AGI Core is the run's final structure. Its requirements deliberately
                span every system, so no single strategy reaches it alone.
            </div>
            ${rows}
            ${s.agiAchieved ? `
                <div class="agi-victory">
                    <div class="agi-victory-title">THE CITY IS AWAKE</div>
                    <div>Reached in ${fmt(s.agiTime ?? 0)} on New Game+ ${s.newGamePlus}.</div>
                    <button id="agi-ngplus" class="build-btn">START NEW GAME+ ${s.newGamePlus + 1}</button>
                </div>` : ''}
        `;
    }
}

function fmt(seconds: number): string {
    const m = Math.floor(seconds / 60);
    return m < 60 ? `${m} minutes` : `${Math.floor(m / 60)}h ${m % 60}m`;
}
