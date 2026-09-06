import { globalResources } from '../../simulation/EconomySystem';
import { FLEET_SPECS, buyFleet, sellFleet, fleetCount, fleetEffects } from '../../simulation/VehicleFleet';

/**
 * Civic fleet section inside the existing garage (Phase 14).
 *
 * Deliberately housed in the garage rather than in a new panel: the player
 * already goes there to think about vehicles, and the brief asks not to expand
 * the vehicle inventory but to connect it to the simulation.
 */
export class FleetSection {
    private root: HTMLDivElement | null = null;

    /** Insert the section into the garage overlay, once. */
    private ensure(): boolean {
        if (this.root) return true;
        const overlay = document.getElementById('garage-overlay');
        if (!overlay) return false;

        this.root = document.createElement('div');
        this.root.id = 'fleet-section';
        overlay.appendChild(this.root);

        this.root.addEventListener('click', (e) => {
            const el = (e.target as HTMLElement).closest('[data-fleet]') as HTMLElement | null;
            if (!el) return;
            const id = el.dataset.fleet!;
            const err = el.dataset.action === 'sell'
                ? sellFleet(globalResources, id)
                : buyFleet(globalResources, id);
            const ui = (window as any).__GAME_UI__;
            if (err) ui?.showNotification(err, true);
            else {
                ui?.playSFX(el.dataset.action === 'sell' ? 'error' : 'purchase');
                ui?.logFeed(`CIVIC FLEET ${el.dataset.action === 'sell' ? 'REDUCED' : 'EXPANDED'}: ${id.toUpperCase()}`);
            }
            this.refresh();
            (window as any).__GARAGE__?.refresh?.();
        });
        return true;
    }

    public refresh() {
        if (!this.ensure() || !this.root) return;
        const s = globalResources;
        const fx = fleetEffects(s);

        this.root.innerHTML = `
            <div class="fleet-head">CIVIC FLEET</div>
            <div class="fleet-note">
                Deployed vehicles that work the city while you do something else.
                Currently: revenue x${fx.revenueMult.toFixed(2)} ·
                ${Math.round(fx.roadCapacity)} extra road capacity ·
                ${Math.round(fx.trafficRelief)} trips/min removed ·
                build time x${fx.buildTimeMult.toFixed(2)} ·
                crisis severity -${Math.round(fx.crisisResist * 100)}% ·
                ${Math.round(fx.energyDraw)} MW draw
            </div>
            <div class="fleet-grid">
                ${FLEET_SPECS.map(spec => {
                    const n = fleetCount(s, spec.id);
                    const locked = spec.requiresTech && !s.unlockedTech.includes(spec.requiresTech);
                    return `
                        <div class="fleet-card ${locked ? 'locked' : ''}">
                            <div class="fleet-top">
                                <span class="fleet-icon">${spec.icon}</span>
                                <span class="fleet-name">${spec.name}</span>
                                <span class="fleet-count">${n}/${spec.max}</span>
                            </div>
                            <div class="fleet-desc">${spec.description}</div>
                            <div class="fleet-effect">${spec.effect}</div>
                            <div class="fleet-cost">$${spec.cost.toLocaleString()} · ${spec.energyC} MW each</div>
                            ${locked
                                ? `<div class="fleet-locked">Requires ${spec.requiresTech!.toUpperCase()} research</div>`
                                : `<div class="fleet-actions">
                                     <button class="fleet-btn" data-fleet="${spec.id}" data-action="buy">BUY</button>
                                     <button class="fleet-btn sell ${n ? '' : 'disabled'}" data-fleet="${spec.id}" data-action="sell">SELL</button>
                                   </div>`}
                        </div>`;
                }).join('')}
            </div>`;
    }
}
