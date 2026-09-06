import { Panel } from './PanelShell';
import { globalResources } from '../../simulation/EconomySystem';
import { MISSIONS, availableMissions } from '../../simulation/MissionSystem';

/** Full mission list with live progress (Phase 8). */
export class MissionPanel extends Panel {
    constructor() {
        super({ id: 'mission-panel', title: 'OBJECTIVES', hotkey: 'Digit6', width: 'min(760px, 94vw)' });
        this.body.addEventListener('click', (e) => {
            const el = (e.target as HTMLElement).closest('[data-mission]') as HTMLElement | null;
            if (!el) return;
            // Pinning tells the HUD which objective to show when several are open.
            const id = el.dataset.mission!;
            globalResources.activeMissionId =
                globalResources.activeMissionId === id ? null : id;
            this.refresh();
        });
    }

    public refresh() {
        const s = globalResources;
        const open = availableMissions(s);
        this.setSubtitle(`${s.completedMissions.length} / ${MISSIONS.length} COMPLETE`);

        const rows = MISSIONS.map(m => {
            const done = s.completedMissions.includes(m.id);
            const unlocked = m.requires.every(r => s.completedMissions.includes(r));
            const p = done ? 1 : unlocked ? m.progress(s) : 0;
            const pinned = s.activeMissionId === m.id;
            const cls = done ? 'done' : !unlocked ? 'locked' : 'active';

            const reward = [
                m.reward.money ? `$${m.reward.money.toLocaleString()}` : '',
                m.reward.researchPoints ? `${m.reward.researchPoints} RP` : '',
                m.reward.tech ? `${m.reward.tech.toUpperCase()} tech` : '',
            ].filter(Boolean).join(' · ');

            return `
                <div class="mission-row ${cls} ${pinned ? 'pinned' : ''}"
                     ${unlocked && !done ? `data-mission="${m.id}"` : ''}>
                    <div class="mission-head">
                        <span class="mission-title">${done ? '✓ ' : ''}${m.title}</span>
                        <span class="mission-pct">${done ? 'COMPLETE' : unlocked ? Math.round(p * 100) + '%' : 'LOCKED'}</span>
                    </div>
                    <div class="mission-obj">${m.objective}</div>
                    <div class="mission-brief">${m.brief}</div>
                    <div class="mission-bar"><div class="mission-fill" style="width:${Math.round(p * 100)}%"></div></div>
                    <div class="mission-reward">REWARD: ${reward || '—'}${pinned ? ' · PINNED' : ''}</div>
                </div>`;
        }).join('');

        this.body.innerHTML =
            (open.length ? '' : '<div class="gp-empty">Every objective is complete.</div>') + rows;
    }
}
