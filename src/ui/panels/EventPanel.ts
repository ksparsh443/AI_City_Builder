import { globalResources } from '../../simulation/EconomySystem';
import { chooseOption, type GameEvent } from '../../simulation/EventSystem';

/**
 * Event decision modal (Phase 9).
 *
 * Not a Panel: an event demands attention, so it sits above everything and does
 * not share the one-at-a-time slot with the browsable panels. It can still be
 * dismissed — ignoring an event is a valid (and costly) choice.
 */
export class EventPanel {
    private root: HTMLDivElement;
    private current: GameEvent | null = null;

    constructor() {
        this.root = document.createElement('div');
        this.root.id = 'event-modal';
        this.root.style.display = 'none';
        document.body.appendChild(this.root);
        (window as any).__EVENT_PANEL__ = this;

        this.root.addEventListener('click', (e) => {
            const target = e.target as HTMLElement;
            if (target.closest('#event-dismiss')) { this.close(); return; }

            const btn = target.closest('[data-opt]') as HTMLElement | null;
            if (!btn || !this.current) return;
            const err = chooseOption(globalResources, this.current.id, Number(btn.dataset.opt));
            if (err) {
                (window as any).__GAME_UI__?.showNotification(err, true);
                return;
            }
            (window as any).__GAME_UI__?.playSFX('purchase');
            this.close();
        });
    }

    public open(ev: GameEvent, severity: number) {
        this.current = ev;
        const s = globalResources;

        const options = ev.options.map((o, i) => {
            const cost = o.cost?.(s) ?? 0;
            const afford = cost <= s.revenue;
            return `
                <button class="event-opt ${afford ? '' : 'disabled'}" data-opt="${i}">
                    <span class="event-opt-label">${o.label}</span>
                    <span class="event-opt-detail">${o.detail}</span>
                    ${cost ? `<span class="event-opt-cost ${afford ? '' : 'short'}">$${cost.toLocaleString()}</span>` : ''}
                </button>`;
        }).join('');

        const mitigated = severity < 1
            ? `<div class="event-mitigated">Security reduced this to ${Math.round(severity * 100)}% severity.</div>`
            : '';

        this.root.innerHTML = `
            <div class="event-card event-${ev.kind}">
                <div class="event-head">
                    <span class="event-icon">${ev.icon}</span>
                    <span class="event-title">${ev.title}</span>
                </div>
                <div class="event-desc">${ev.description}</div>
                ${mitigated}
                <div class="event-opts">${options}</div>
                <button id="event-dismiss" class="event-dismiss">IGNORE IT (keep the default penalty)</button>
            </div>`;
        this.root.style.display = 'flex';
    }

    public close() {
        this.root.style.display = 'none';
        this.current = null;
    }
}
