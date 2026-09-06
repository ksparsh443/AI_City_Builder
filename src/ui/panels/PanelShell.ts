/**
 * Shared chrome for the secondary panels (Phase 23).
 *
 * The primary HUD carries only what the player needs every second — money,
 * population, data, compute, energy and the current objective. Everything else
 * lives behind one of these, opened by a key or a tab, and only one is open at
 * a time so the 3D view is never buried.
 */

export interface PanelOptions {
    id: string;
    title: string;
    /** Key that toggles it, as a KeyboardEvent.code. */
    hotkey?: string;
    /** Shown next to the title. */
    subtitle?: string;
    width?: string;
}

/** Every panel ever created, so opening one can close the rest. */
const registry: Panel[] = [];

export class Panel {
    protected root: HTMLDivElement;
    protected body: HTMLDivElement;
    private subtitleEl: HTMLDivElement;
    private open = false;

    constructor(private opts: PanelOptions) {
        this.root = document.createElement('div');
        this.root.id = opts.id;
        this.root.className = 'game-panel';
        if (opts.width) this.root.style.width = opts.width;
        this.root.innerHTML = `
            <div class="gp-head">
                <div>
                    <div class="gp-title">${opts.title}</div>
                    <div class="gp-sub"></div>
                </div>
                <button class="gp-close" type="button">CLOSE${opts.hotkey ? ` [${keyLabel(opts.hotkey)}]` : ''}</button>
            </div>
            <div class="gp-body"></div>
        `;
        document.body.appendChild(this.root);

        this.body = this.root.querySelector('.gp-body') as HTMLDivElement;
        this.subtitleEl = this.root.querySelector('.gp-sub') as HTMLDivElement;
        if (opts.subtitle) this.subtitleEl.textContent = opts.subtitle;

        (this.root.querySelector('.gp-close') as HTMLButtonElement)
            .addEventListener('click', () => this.hide());

        this.root.style.display = 'none';
        registry.push(this);

        if (opts.hotkey) {
            document.addEventListener('keydown', (e) => {
                const t = e.target as HTMLElement | null;
                if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
                if (e.code === opts.hotkey) this.toggle();
                else if (e.code === 'Escape' && this.open) this.hide();
            });
        }
    }

    public isOpen(): boolean { return this.open; }

    public show() {
        // One panel at a time — stacked translucent panels over a 3D scene are
        // unreadable, and the player loses track of what they opened.
        for (const p of registry) if (p !== this && p.open) p.hide();
        this.open = true;
        this.root.style.display = 'flex';
        this.refresh();
    }

    public hide() {
        this.open = false;
        this.root.style.display = 'none';
    }

    public toggle() { this.open ? this.hide() : this.show(); }

    protected setSubtitle(text: string) { this.subtitleEl.textContent = text; }

    /** Subclasses rebuild their contents here. Called on open and on tick. */
    public refresh() { /* overridden */ }

    /** Called every frame by the HUD; only does work while visible. */
    public tick() { if (this.open) this.refresh(); }
}

function keyLabel(code: string): string {
    return code.replace(/^Key/, '').replace(/^Digit/, '');
}

/** Refresh whichever panel is currently open. */
export function tickPanels() {
    for (const p of registry) p.tick();
}

export function closeAllPanels() {
    for (const p of registry) p.hide();
}

export function anyPanelOpen(): boolean {
    return registry.some(p => p.isOpen());
}
