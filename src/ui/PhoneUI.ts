import { globalResources } from '../simulation/EconomySystem';

export class PhoneUI {
    private visible = false;
    private el: HTMLElement | null = null;

    constructor() {
        this.el = document.getElementById('phone-overlay');
        document.addEventListener('keydown', (e) => {
            if (e.code === 'KeyP') this.toggle();
        });
        // Close if clicking outside phone body
        document.getElementById('phone-overlay')?.addEventListener('click', (e) => {
            if ((e.target as HTMLElement).id === 'phone-overlay') this.hide();
        });
    }

    toggle() { this.visible ? this.hide() : this.show(); }

    show() {
        if (!this.el) return;
        this.visible = true;
        this.el.style.display = 'flex';
        this.refresh();
    }

    hide() {
        if (!this.el) return;
        this.visible = false;
        this.el.style.display = 'none';
    }

    refresh() {
        // Economy tab
        const econTab = document.getElementById('phone-econ');
        if (econTab) {
            econTab.innerHTML = `
                <div class="phone-stat"><span>💰 Funds</span><b>$${Math.floor(globalResources.revenue).toLocaleString()}</b></div>
                <div class="phone-stat"><span>📈 Rate/s</span><b style="color:${globalResources.revenueRate >= 0 ? '#2ecc71' : '#e74c3c'}">$${globalResources.revenueRate.toFixed(1)}</b></div>
                <div class="phone-stat"><span>⚡ Compute</span><b>${Math.floor(globalResources.compute)}</b></div>
                <div class="phone-stat"><span>📊 Data</span><b>${Math.floor(globalResources.data)}</b></div>
                <div class="phone-stat"><span>🔬 Research</span><b>${Math.floor(globalResources.research)}</b></div>
                <div class="phone-stat"><span>🏙 Efficiency</span><b>${(globalResources.cityEfficiency * 100).toFixed(0)}%</b></div>
                <div class="phone-stat"><span>💹 Token Price</span><b>$${globalResources.tokenMarketPrice.toFixed(3)}</b></div>
                <div class="phone-stat"><span>⚠ Glitching</span><b style="color:#e74c3c">${globalResources.glitchCount}</b></div>
            `;
        }
    }

    openApp(app: string) {
        document.querySelectorAll('.phone-app-panel').forEach(p => (p as HTMLElement).style.display = 'none');
        const panel = document.getElementById(`phone-${app}`);
        if (panel) { panel.style.display = 'block'; this.refresh(); }
    }
}
