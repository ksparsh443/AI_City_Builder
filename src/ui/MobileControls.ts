import { touchInput, resetTouchInput } from './TouchInput';

/** A button that replays a keyboard control the desktop build already has. */
interface KeyButton {
    /** KeyboardEvent.code to synthesise. */
    code: string;
    label: string;
    title: string;
}

/**
 * Buttons dispatch real KeyboardEvents on `document` with `bubbles: true`, so
 * every existing listener — whether it registered on `document` (PhoneUI) or on
 * `window` (Renderer, Superpowers, BoatSystem) — sees them without a single
 * call-site change.
 */
const ACTION_BUTTONS: KeyButton[] = [
    { code: 'KeyF', label: 'F', title: 'Enter / exit vehicle' },
    { code: 'KeyH', label: 'H', title: 'Enter / exit building' },
    { code: 'KeyE', label: 'E', title: 'Buy parcel' },
    { code: 'KeyM', label: 'MAP', title: 'City map' },
    { code: 'KeyV', label: 'CAM', title: 'Camera mode' },
    { code: 'KeyQ', label: 'HIT', title: 'Melee' },
    // City panels. Every letter key is taken by movement, vehicles and powers,
    // so the panels live on the free digits — and these replay them.
    { code: 'Digit6', label: 'OBJ', title: 'Objectives' },
    { code: 'Digit7', label: 'RES', title: 'Research' },
    { code: 'Digit8', label: 'AGT', title: 'AI agents' },
];

const STICK_RADIUS = 62;       // px from stick centre to full deflection
const SPRINT_THRESHOLD = 0.86; // stick deflection that engages a sprint
const LOOK_SENSITIVITY = 1.0;  // multiplier on raw pixel deltas
const TAP_SLOP = 12;           // px a look drag may move and still count as a tap

/**
 * On-screen controls for touch devices.
 *
 * Left thumb drives an analog stick that writes into `touchInput`; the canvas
 * itself is the look surface; action buttons replay the existing keyboard
 * bindings. Nothing here is mounted on desktop.
 */
export class MobileControls {
    private root!: HTMLDivElement;
    private stickBase!: HTMLDivElement;
    private stickKnob!: HTMLDivElement;

    /** Pointer id currently owning each surface, or null. */
    private stickPointer: number | null = null;
    private lookPointer: number | null = null;
    private stickOrigin = { x: 0, y: 0 };
    private lastLook = { x: 0, y: 0 };
    private lookMoved = 0;

    /** Live pinch state for third-person zoom. */
    private pinchTouches = new Map<number, { x: number; y: number }>();
    private pinchDistance = 0;

    constructor(private canvas: HTMLCanvasElement) {
        this.buildDom();
        this.bindStick();
        this.bindLook();
        document.body.classList.add('is-mobile');
    }

    // -- DOM ----------------------------------------------------------

    private buildDom() {
        this.root = document.createElement('div');
        this.root.id = 'mobile-controls';
        this.root.innerHTML = `
            <div id="mc-stick"><div id="mc-knob"></div></div>
            <div id="mc-actions">
                <button class="mc-btn mc-fire" data-fire="1" title="Fire">FIRE</button>
                <button class="mc-btn mc-jump" data-code="Space" title="Jump">JUMP</button>
            </div>
            <div id="mc-utility">
                ${ACTION_BUTTONS.map(b =>
                    `<button class="mc-btn mc-small" data-code="${b.code}" title="${b.title}">${b.label}</button>`
                ).join('')}
            </div>
        `;
        document.body.appendChild(this.root);

        this.stickBase = this.root.querySelector('#mc-stick') as HTMLDivElement;
        this.stickKnob = this.root.querySelector('#mc-knob') as HTMLDivElement;

        this.root.querySelectorAll<HTMLButtonElement>('.mc-btn').forEach(btn => this.bindButton(btn));
    }

    /**
     * Press and release map onto keydown/keyup. `pointercancel` matters as much
     * as `pointerup`: a thumb that slides off a button would otherwise leave
     * the key latched down forever.
     */
    private bindButton(btn: HTMLButtonElement) {
        const code = btn.dataset.code;
        const isFire = btn.dataset.fire === '1';

        const press = (e: PointerEvent) => {
            e.preventDefault();
            e.stopPropagation();
            btn.classList.add('held');
            btn.setPointerCapture?.(e.pointerId);
            if (isFire) this.setFiring(true);
            else if (code) this.sendKey(code, true);
        };
        const release = (e: PointerEvent) => {
            if (!btn.classList.contains('held')) return;
            e.preventDefault();
            e.stopPropagation();
            btn.classList.remove('held');
            if (isFire) this.setFiring(false);
            else if (code) this.sendKey(code, false);
        };

        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('contextmenu', e => e.preventDefault());
    }

    private sendKey(code: string, down: boolean) {
        document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
    }

    private setFiring(on: boolean) {
        const aim = (window as any).__RENDERER__?.aim;
        if (aim) aim.isFiring = on;
    }

    // -- Left stick ---------------------------------------------------

    private bindStick() {
        const rectCentre = () => {
            const r = this.stickBase.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        };

        this.stickBase.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            this.stickPointer = e.pointerId;
            this.stickBase.setPointerCapture?.(e.pointerId);
            this.stickOrigin = rectCentre();
            this.updateStick(e.clientX, e.clientY);
        });

        this.stickBase.addEventListener('pointermove', (e) => {
            if (e.pointerId !== this.stickPointer) return;
            e.preventDefault();
            this.updateStick(e.clientX, e.clientY);
        });

        const end = (e: PointerEvent) => {
            if (e.pointerId !== this.stickPointer) return;
            this.stickPointer = null;
            touchInput.moveX = 0;
            touchInput.moveY = 0;
            touchInput.sprint = false;
            touchInput.active = false;
            this.stickKnob.style.transform = 'translate(-50%, -50%)';
        };
        this.stickBase.addEventListener('pointerup', end);
        this.stickBase.addEventListener('pointercancel', end);
    }

    private updateStick(clientX: number, clientY: number) {
        let dx = clientX - this.stickOrigin.x;
        let dy = clientY - this.stickOrigin.y;
        const dist = Math.hypot(dx, dy);
        if (dist > STICK_RADIUS) {
            dx = (dx / dist) * STICK_RADIUS;
            dy = (dy / dist) * STICK_RADIUS;
        }

        touchInput.moveX = dx / STICK_RADIUS;
        // Screen Y grows downward; forward is up the screen.
        touchInput.moveY = -dy / STICK_RADIUS;
        touchInput.active = true;
        touchInput.sprint = Math.min(1, dist / STICK_RADIUS) > SPRINT_THRESHOLD;

        this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    }

    // -- Look surface (the canvas itself) ------------------------------

    private bindLook() {
        this.canvas.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse') return;
            this.pinchTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (this.pinchTouches.size === 2) { this.pinchDistance = this.currentPinch(); return; }
            if (this.lookPointer !== null) return;
            this.lookPointer = e.pointerId;
            this.lastLook = { x: e.clientX, y: e.clientY };
            this.lookMoved = 0;
        }, { passive: true });

        this.canvas.addEventListener('pointermove', (e) => {
            if (e.pointerType === 'mouse') return;

            if (this.pinchTouches.has(e.pointerId)) {
                this.pinchTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
            if (this.pinchTouches.size >= 2) {
                const d = this.currentPinch();
                if (this.pinchDistance > 0) {
                    (window as any).__RENDERER__?.zoomBy((this.pinchDistance - d) * 0.05);
                }
                this.pinchDistance = d;
                this.lookPointer = null;   // a pinch is never also a look
                return;
            }

            if (e.pointerId !== this.lookPointer) return;
            const dx = e.clientX - this.lastLook.x;
            const dy = e.clientY - this.lastLook.y;
            this.lastLook = { x: e.clientX, y: e.clientY };
            this.lookMoved += Math.hypot(dx, dy);
            touchInput.lookX += dx * LOOK_SENSITIVITY;
            touchInput.lookY += dy * LOOK_SENSITIVITY;
        }, { passive: true });

        const end = (e: PointerEvent) => {
            this.pinchTouches.delete(e.pointerId);
            if (this.pinchTouches.size < 2) this.pinchDistance = 0;
            if (e.pointerId === this.lookPointer) this.lookPointer = null;
        };
        this.canvas.addEventListener('pointerup', end, { passive: true });
        this.canvas.addEventListener('pointercancel', end, { passive: true });

        // A drag must not also register as a build/placement click.
        this.canvas.addEventListener('click', (e) => {
            if (this.lookMoved > TAP_SLOP) { e.stopPropagation(); e.preventDefault(); }
            this.lookMoved = 0;
        }, true);
    }

    private currentPinch(): number {
        const pts = [...this.pinchTouches.values()];
        if (pts.length < 2) return 0;
        return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }

    /** Hide the pad while a full-screen panel is open, and drop any held input. */
    public setVisible(visible: boolean) {
        this.root.style.display = visible ? 'block' : 'none';
        if (!visible) {
            resetTouchInput();
            this.stickPointer = null;
            this.lookPointer = null;
            this.stickKnob.style.transform = 'translate(-50%, -50%)';
        }
    }
}
