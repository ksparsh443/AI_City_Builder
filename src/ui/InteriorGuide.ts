import { IS_MOBILE } from '../util/Device';

/** One line of guidance: what the control is, and how to trigger it. */
interface GuideStep {
    /** Desktop binding, shown as a key chip. */
    key: string;
    /** Touch equivalent, shown instead of `key` on mobile. */
    touch: string;
    text: string;
}

/**
 * The "what do I actually do in here" panel.
 *
 * Walking into a building used to drop the player into a room with no prompt
 * beyond a one-line log entry that had already scrolled away. This lists the
 * controls that genuinely work inside an interior — nothing aspirational — and
 * folds away once the player has read it.
 */
export class InteriorGuide {
    private root: HTMLDivElement;
    private body: HTMLDivElement;
    private titleEl: HTMLDivElement;
    private subtitleEl: HTMLDivElement;
    private collapsed = false;

    private static readonly STORAGE_KEY = 'interiorGuideCollapsed';

    constructor() {
        this.collapsed = this.readCollapsed();

        this.root = document.createElement('div');
        this.root.id = 'interior-guide';
        this.root.innerHTML = `
            <div id="ig-head">
                <div>
                    <div id="ig-title">BUILDING</div>
                    <div id="ig-sub"></div>
                </div>
                <button id="ig-toggle" type="button">${this.collapsed ? '▾' : '▴'}</button>
            </div>
            <div id="ig-body"></div>
        `;
        document.body.appendChild(this.root);

        this.body = this.root.querySelector('#ig-body') as HTMLDivElement;
        this.titleEl = this.root.querySelector('#ig-title') as HTMLDivElement;
        this.subtitleEl = this.root.querySelector('#ig-sub') as HTMLDivElement;

        const toggle = this.root.querySelector('#ig-toggle') as HTMLButtonElement;
        toggle.addEventListener('click', () => {
            this.collapsed = !this.collapsed;
            this.writeCollapsed();
            this.applyCollapsed();
        });

        this.applyCollapsed();
        this.hide();
    }

    /** localStorage throws in some privacy modes, so both sides are guarded. */
    private readCollapsed(): boolean {
        try { return localStorage.getItem(InteriorGuide.STORAGE_KEY) === '1'; }
        catch { return false; }
    }
    private writeCollapsed() {
        try { localStorage.setItem(InteriorGuide.STORAGE_KEY, this.collapsed ? '1' : '0'); }
        catch { /* private mode — the panel simply reopens next time */ }
    }

    private applyCollapsed() {
        this.body.style.display = this.collapsed ? 'none' : 'block';
        const toggle = this.root.querySelector('#ig-toggle');
        if (toggle) toggle.textContent = this.collapsed ? '▾' : '▴';
    }

    /**
     * Steps for the interior the player just walked into.
     *
     * Every entry maps onto a control that exists today: movement and jump come
     * from PlayerMovement, the stairwell is the shaft BuildingInterior builds on
     * the -X side, furnishing is GameEngine.placeFurniture driven by the
     * `.furn-btn` bar, and H is Renderer.toggleInterior.
     */
    private stepsFor(kind: string, floors: number): GuideStep[] {
        const steps: GuideStep[] = [
            { key: 'W A S D', touch: 'LEFT STICK', text: 'Walk around the room' },
            { key: 'DRAG MOUSE', touch: 'DRAG SCREEN', text: 'Look around' },
            { key: 'SPACE', touch: 'JUMP', text: 'Jump' },
        ];

        if (floors > 1) {
            steps.push({
                key: 'W A S D', touch: 'LEFT STICK',
                text: `Take the stairwell on the WEST wall — ${floors} floors to explore`,
            });
        }

        steps.push(
            {
                key: 'CLICK', touch: 'TAP',
                text: 'Pick an item from the FURNISH bar at the bottom, then click the floor to place it',
            },
            { key: 'RIGHT-CLICK', touch: 'CANCEL', text: 'Stop placing furniture' },
        );

        if (kind === 'gunstore') {
            steps.push({ key: '1 – 5', touch: 'TAP HUD', text: 'Switch weapons: pistol, SMG, plasma, rocket, fists' });
        }

        steps.push({ key: 'H', touch: 'H BUTTON', text: 'Go back to the door on the ground floor and exit' });
        return steps;
    }

    /** Show the panel for a building the player has just entered. */
    public show(label: string, kind: string, floors: number) {
        this.titleEl.textContent = label.toUpperCase();
        this.subtitleEl.textContent = floors > 1
            ? `${floors} FLOORS · YOU ARE INSIDE`
            : 'YOU ARE INSIDE';

        this.body.innerHTML = this.stepsFor(kind, floors).map(s => `
            <div class="ig-row">
                <span class="ig-key">${IS_MOBILE ? s.touch : s.key}</span>
                <span class="ig-text">${s.text}</span>
            </div>
        `).join('');

        this.root.style.display = 'block';
    }

    public hide() {
        this.root.style.display = 'none';
    }
}
