import { Panel } from './PanelShell';
import { globalResources } from '../../simulation/EconomySystem';
import { CATEGORIES, leaderboard, playerRank, type LeaderboardCategory } from '../../simulation/Leaderboard';

/** Multi-category leaderboard (Phase 21). */
export class LeaderboardPanel extends Panel {
    private category: LeaderboardCategory = 'wealth';

    constructor() {
        super({ id: 'leaderboard-panel', title: 'GLOBAL STANDINGS', hotkey: 'Digit9', width: 'min(700px, 94vw)' });
        this.body.addEventListener('click', (e) => {
            const el = (e.target as HTMLElement).closest('[data-cat]') as HTMLElement | null;
            if (!el) return;
            this.category = el.dataset.cat as LeaderboardCategory;
            this.refresh();
        });
    }

    public refresh() {
        const s = globalResources;
        const cat = CATEGORIES.find(c => c.id === this.category)!;
        this.setSubtitle(`${cat.label} · YOUR RANK #${playerRank(s, this.category)}`);

        const tabs = CATEGORIES.map(c =>
            `<button class="lb-tab ${c.id === this.category ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`
        ).join('');

        const rows = leaderboard(s, this.category).map((r, i) => `
            <div class="lb-row ${r.isPlayer ? 'me' : ''}">
                <span class="lb-rank">${i + 1}</span>
                <span class="lb-name">${r.name}</span>
                <span class="lb-val">${cat.format(r.value)}</span>
            </div>`).join('');

        this.body.innerHTML = `<div class="lb-tabs">${tabs}</div><div class="lb-list">${rows}</div>`;
    }
}
