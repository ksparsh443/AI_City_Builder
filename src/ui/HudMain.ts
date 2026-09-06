import { globalResources } from '../simulation/EconomySystem';
import { primaryMission } from '../simulation/MissionSystem';
import { gridStatus } from '../simulation/EnergySystem';
import { trafficStatus } from '../simulation/TrafficSystem';
import { findBottlenecks } from '../simulation/AdvisorContext';
import { saveGame, loadGame, deleteSave, saveDescription } from '../simulation/SaveSystem';
import { tickPanels } from './panels/PanelShell';
import { ResearchPanel } from './panels/ResearchPanel';
import { AgentPanel } from './panels/AgentPanel';
import { MissionPanel } from './panels/MissionPanel';
import { AGIPanel } from './panels/AGIPanel';
import { LeaderboardPanel } from './panels/LeaderboardPanel';
import { EventPanel } from './panels/EventPanel';
import { BuildingInspector } from './panels/BuildingInspector';
import { FleetSection } from './panels/FleetSection';

/**
 * The primary HUD (Phase 23).
 *
 * Only six things live here, because they are the six the player needs every
 * second: money, population, data, compute, energy and the current objective.
 * A seventh strip surfaces the single most urgent problem, so the answer to
 * "what is going wrong?" is never more than a glance away.
 *
 * Everything else — research, agents, missions, standings, AGI — is a panel
 * behind a key. This class owns them, so there is one place that knows what the
 * player can open.
 */
export class HudMain {
    public readonly research = new ResearchPanel();
    public readonly agents = new AgentPanel();
    public readonly missions = new MissionPanel();
    public readonly agi = new AGIPanel();
    public readonly standings = new LeaderboardPanel();
    public readonly events = new EventPanel();
    public readonly inspector = new BuildingInspector();
    public readonly fleet = new FleetSection();

    private root: HTMLDivElement;
    private alertEl!: HTMLDivElement;

    constructor() {
        this.root = document.createElement('div');
        this.root.id = 'hud-main';
        this.root.innerHTML = `
            <div id="hm-stats">
                ${stat('money', 'FUNDS', '#2ecc71')}
                ${stat('pop', 'POPULATION', '#00ffff')}
                ${stat('data', 'DATA', '#00ffff')}
                ${stat('compute', 'COMPUTE', '#ffaa00')}
                ${stat('energy', 'POWER GRID', '#4fc3f7')}
            </div>
            <div id="hm-objective">
                <div id="hm-obj-label">CURRENT OBJECTIVE</div>
                <div id="hm-obj-text">—</div>
                <div id="hm-obj-bar"><div id="hm-obj-fill"></div></div>
            </div>
            <div id="hm-alert"></div>
            <div id="hm-tabs">
                <button data-panel="missions">OBJECTIVES <b>6</b></button>
                <button data-panel="research">RESEARCH <b>7</b></button>
                <button data-panel="agents">AGENTS <b>8</b></button>
                <button data-panel="standings">RANKS <b>9</b></button>
                <button data-panel="agi">AGI <b>0</b></button>
                <button data-save="save">SAVE</button>
                <button data-save="load">LOAD</button>
            </div>
        `;
        document.body.appendChild(this.root);
        this.alertEl = this.root.querySelector('#hm-alert') as HTMLDivElement;

        this.root.addEventListener('click', (e) => {
            const el = (e.target as HTMLElement).closest('button') as HTMLElement | null;
            if (!el) return;
            if (el.dataset.panel) this.openPanel(el.dataset.panel);
            else if (el.dataset.save) this.handleSave(el.dataset.save);
        });
    }

    private openPanel(name: string) {
        const map: Record<string, { toggle: () => void }> = {
            missions: this.missions, research: this.research, agents: this.agents,
            standings: this.standings, agi: this.agi,
        };
        map[name]?.toggle();
    }

    private handleSave(action: string) {
        const ge = (window as any).__GAME_ENGINE__;
        if (!ge) return;
        if (action === 'save') { saveGame(ge.saveSource); return; }

        const desc = saveDescription();
        if (!desc) {
            (window as any).__GAME_UI__?.showNotification('NO SAVED CITY FOUND', true);
            return;
        }
        // Loading discards the current run, so it is confirmed rather than
        // instant — an accidental click here would be unrecoverable.
        if (!confirm(`Load saved city?\n\n${desc}\n\nThis replaces your current city.`)) return;
        loadGame(ge.restoreTarget);
    }

    public wipeSave() {
        if (!confirm('Delete the saved city permanently?')) return;
        deleteSave();
        (window as any).__GAME_UI__?.showNotification('SAVE DELETED');
    }

    public update() {
        const s = globalResources;

        set('money', `$${compact(s.revenue)}`,
            `${s.revenueRate >= 0 ? '+' : ''}${Math.round(s.revenueRate)}/s`,
            s.revenueRate >= 0 ? '#2ecc71' : '#e74c3c');

        set('pop', compact(s.population),
            `${compact(s.housingCapacity)} homes · ${Math.round(s.happiness * 100)}% happy`,
            s.housingCapacity > 0 && s.population >= s.housingCapacity * 0.93 ? '#f39c12' : '#00ffff');

        set('data', compact(s.data), s.data < 0 ? 'DEFICIT/s' : 'surplus/s',
            s.data < 0 ? '#e74c3c' : '#00ffff');

        set('compute', compact(s.compute), s.compute < 0 ? 'DEFICIT/s' : 'surplus/s',
            s.compute < 0 ? '#e74c3c' : '#ffaa00');

        const grid = gridStatus(s);
        set('energy', `${Math.round(s.gridLoad * 100)}%`,
            `${Math.round(s.energyConsumption)} / ${Math.round(s.energyProduction)} MW · ${grid.label}`,
            grid.color);

        // ── Objective ────────────────────────────────────────────────
        const mission = primaryMission(s);
        const objText = document.getElementById('hm-obj-text');
        const objFill = document.getElementById('hm-obj-fill');
        if (objText && objFill) {
            if (mission) {
                objText.textContent = mission.objective;
                objFill.style.width = `${Math.round(mission.progress(s) * 100)}%`;
            } else {
                objText.textContent = s.agiAchieved ? 'AGI ACHIEVED — start New Game+' : 'All objectives complete';
                objFill.style.width = '100%';
            }
        }

        // ── The single most urgent problem ───────────────────────────
        const top = findBottlenecks(s)[0];
        const traffic = trafficStatus(s);
        if (top && top.severity >= 50) {
            this.alertEl.className = top.severity >= 80 ? 'critical' : 'warn';
            this.alertEl.innerHTML = `<b>${top.finding}</b> ${top.action}`;
        } else {
            this.alertEl.className = 'ok';
            this.alertEl.innerHTML =
                `City efficiency ${Math.round(s.cityEfficiency * 100)}% · traffic ${traffic.label} · ` +
                `${s.agentsDeployed}/${s.agentCapacity} agents · ${Math.floor(s.researchPoints)} RP · ${s.era}`;
        }

        tickPanels();
        this.inspector.refresh();
    }
}

function stat(id: string, label: string, color: string): string {
    return `
        <div class="hm-stat">
            <div class="hm-label">${label}</div>
            <div class="hm-value" id="hm-${id}" style="color:${color}">—</div>
            <div class="hm-sub" id="hm-${id}-sub"></div>
        </div>`;
}

function set(id: string, value: string, sub: string, color: string) {
    const v = document.getElementById(`hm-${id}`);
    const su = document.getElementById(`hm-${id}-sub`);
    if (v) { v.textContent = value; v.style.color = color; }
    if (su) su.textContent = sub;
}

function compact(n: number): string {
    const abs = Math.abs(n);
    if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (abs >= 1e4) return (n / 1e3).toFixed(1) + 'K';
    return Math.floor(n).toLocaleString();
}
