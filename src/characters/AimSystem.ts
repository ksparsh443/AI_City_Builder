import * as THREE from 'three';

/** A thing worth putting a reticle on. */
export interface AimTarget {
    pos: THREE.Vector3;
    kind: 'citizen' | 'vehicle' | 'hero' | 'villain';
    label: string;
}

/** What the aim system needs from the renderer, kept structural to avoid a cycle. */
export interface AimHost {
    camera: THREE.PerspectiveCamera;
    /** Push every live target into `out`; called once per scan. */
    collectTargets(out: AimTarget[]): void;
}

export interface WeaponAim {
    name: string;
    /** Cone half-angle in radians applied to each shot. */
    spread: number;
    /** Upward camera kick per shot, radians. */
    recoil: number;
    /** Sideways kick, randomly signed. */
    recoilYaw: number;
    /** Minimum seconds between shots. */
    fireDelay: number;
    /** True for hold-to-fire weapons. */
    automatic: boolean;
    /** Reticle gap in px at rest. */
    gap: number;
}

/** Indexed to match Renderer.currentWeaponIndex. */
const WEAPONS: WeaponAim[] = [
    { name: 'PISTOL', spread: 0.010, recoil: 0.030, recoilYaw: 0.008, fireDelay: 0.22,  automatic: false, gap: 9 },
    { name: 'SMG',    spread: 0.028, recoil: 0.014, recoilYaw: 0.010, fireDelay: 0.075, automatic: true,  gap: 15 },
    { name: 'PLASMA', spread: 0.006, recoil: 0.022, recoilYaw: 0.004, fireDelay: 0.34,  automatic: false, gap: 11 },
    { name: 'ROCKET', spread: 0.003, recoil: 0.085, recoilYaw: 0.014, fireDelay: 0.95,  automatic: false, gap: 18 },
    { name: 'FISTS',  spread: 0.000, recoil: 0.010, recoilYaw: 0.004, fireDelay: 0.40,  automatic: false, gap: 22 },
];

const HIP_FOV = 60;
const ADS_FOV = 34;

/**
 * Aiming: reticle, aim-down-sights, spread, recoil, target acquisition, hit
 * markers and floating damage numbers.
 *
 * Recoil is *published*, not applied — the renderer adds `recoilPitch` and
 * `recoilYaw` on top of the player's own look angles, so a kick never fights
 * the mouse for ownership of the camera and always settles back to where the
 * player was actually aiming.
 */
export class AimSystem {
    /** Held right mouse while pointer-locked. */
    public isAds = false;
    /** True while the fire button is held, for automatic weapons. */
    public isFiring = false;

    public recoilPitch = 0;
    public recoilYaw = 0;

    private weaponIndex = 0;
    private cooldown = 0;
    /** Grows while firing, decays at rest — widens the reticle and the cone. */
    private bloom = 0;
    private currentGap = 10;

    private target: AimTarget | null = null;
    private scanTimer = 0;
    private scratch: AimTarget[] = [];

    private root!: HTMLElement;
    private ticks: HTMLElement[] = [];
    private dot!: HTMLElement;
    private hitMark!: HTMLElement;
    private targetLabel!: HTMLElement;
    private hitFlash = 0;
    private hitWasKill = false;

    private damageLayer!: HTMLElement;
    private damageNumbers: { el: HTMLElement; world: THREE.Vector3; life: number; rise: number }[] = [];

    private visible = false;

    constructor(private host: AimHost) {
        this.buildDom();
    }

    // ── DOM ──────────────────────────────────────────────────────────────────

    private buildDom() {
        // The legacy static crosshair is replaced wholesale by this reticle.
        const legacy = document.getElementById('crosshair');
        if (legacy) legacy.style.display = 'none';

        this.root = document.createElement('div');
        this.root.id = 'aim-reticle';
        Object.assign(this.root.style, {
            position: 'fixed', left: '50%', top: '50%', width: '0', height: '0',
            pointerEvents: 'none', zIndex: '2600', display: 'none',
        });

        // Four ticks that spread apart as accuracy degrades.
        for (let i = 0; i < 4; i++) {
            const tick = document.createElement('div');
            const vertical = i < 2;
            Object.assign(tick.style, {
                position: 'absolute',
                width: vertical ? '2px' : '9px',
                height: vertical ? '9px' : '2px',
                background: '#eafcff',
                boxShadow: '0 0 4px rgba(0,0,0,0.9)',
                transform: 'translate(-50%,-50%)',
            });
            this.ticks.push(tick);
            this.root.appendChild(tick);
        }

        this.dot = document.createElement('div');
        Object.assign(this.dot.style, {
            position: 'absolute', width: '2px', height: '2px', borderRadius: '50%',
            background: '#eafcff', transform: 'translate(-50%,-50%)',
            boxShadow: '0 0 4px rgba(0,0,0,0.9)',
        });
        this.root.appendChild(this.dot);

        // Hit marker: four diagonal strokes, flashed on a confirmed hit.
        this.hitMark = document.createElement('div');
        Object.assign(this.hitMark.style, {
            position: 'absolute', width: '34px', height: '34px',
            transform: 'translate(-50%,-50%)', opacity: '0',
        });
        this.hitMark.innerHTML = [0, 1, 2, 3].map(i => {
            const rot = i % 2 === 0 ? 45 : -45;
            const x = i < 2 ? -9 : 9;
            const y = i % 2 === 0 ? -9 : 9;
            return `<div style="position:absolute;left:50%;top:50%;width:2px;height:10px;background:currentColor;
                    transform:translate(${x}px,${y}px) rotate(${rot}deg);"></div>`;
        }).join('');
        this.root.appendChild(this.hitMark);

        this.targetLabel = document.createElement('div');
        Object.assign(this.targetLabel.style, {
            position: 'absolute', left: '0', top: '26px', transform: 'translateX(-50%)',
            whiteSpace: 'nowrap', fontSize: '10px', letterSpacing: '1px',
            fontFamily: "'Silkscreen', monospace", color: '#ff8a8a',
            textShadow: '0 0 6px rgba(0,0,0,0.95)', opacity: '0',
        });
        this.root.appendChild(this.targetLabel);
        document.body.appendChild(this.root);

        this.damageLayer = document.createElement('div');
        this.damageLayer.id = 'damage-numbers';
        Object.assign(this.damageLayer.style, {
            position: 'fixed', inset: '0', pointerEvents: 'none',
            overflow: 'hidden', zIndex: '2550', fontFamily: "'Silkscreen', monospace",
        });
        document.body.appendChild(this.damageLayer);
    }

    // ── Public API ───────────────────────────────────────────────────────────

    public setVisible(v: boolean) {
        this.visible = v;
        this.root.style.display = v ? 'block' : 'none';
        if (!v) { this.isAds = false; this.isFiring = false; }
    }

    public setWeapon(idx: number) {
        this.weaponIndex = THREE.MathUtils.clamp(idx, 0, WEAPONS.length - 1);
        this.bloom = 0;
    }

    public get weapon(): WeaponAim { return WEAPONS[this.weaponIndex]; }
    public get isAutomatic(): boolean { return this.weapon.automatic; }

    /** Mouse sensitivity multiplier — slower while sighted, for fine aim. */
    public get sensitivity(): number { return this.isAds ? 0.42 : 1; }

    public setAds(on: boolean) {
        this.isAds = on && this.visible;
    }

    /** True when the weapon is off cooldown and may fire this frame. */
    public canFire(): boolean { return this.cooldown <= 0; }

    /**
     * Register a shot: starts the cooldown, kicks the camera and blooms the
     * reticle. Call immediately before spawning the projectile.
     */
    public noteShot() {
        const w = this.weapon;
        this.cooldown = w.fireDelay;
        const adsScale = this.isAds ? 0.6 : 1;
        this.recoilPitch += w.recoil * adsScale;
        this.recoilYaw += (Math.random() - 0.5) * 2 * w.recoilYaw * adsScale;
        this.bloom = Math.min(1, this.bloom + (w.automatic ? 0.22 : 0.5));
    }

    /**
     * Direction for a shot: the camera forward, scattered by the current cone,
     * then nudged toward an acquired target so a reticle sitting on an enemy
     * actually connects.
     */
    public aimDirection(): THREE.Vector3 {
        const dir = new THREE.Vector3();
        this.host.camera.getWorldDirection(dir);

        const w = this.weapon;
        const cone = w.spread * (this.isAds ? 0.35 : 1) * (1 + this.bloom * 1.6);
        if (cone > 0) {
            // Random offset perpendicular to the aim axis.
            const up = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
            const right = new THREE.Vector3().crossVectors(dir, up).normalize();
            const trueUp = new THREE.Vector3().crossVectors(right, dir).normalize();
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * cone;
            dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(trueUp, Math.sin(a) * r).normalize();
        }

        // Soft aim assist: only corrects when already very close to on-target,
        // so it sharpens deliberate aim rather than aiming for the player.
        if (this.target) {
            const origin = this.host.camera.getWorldPosition(new THREE.Vector3());
            const toTarget = this.target.pos.clone().add(new THREE.Vector3(0, 1.4, 0)).sub(origin).normalize();
            if (dir.dot(toTarget) > 0.985) dir.lerp(toTarget, 0.35).normalize();
        }
        return dir;
    }

    /** Flash the hit marker. */
    public registerHit(kill = false) {
        this.hitFlash = 0.18;
        this.hitWasKill = kill;
    }

    /** Floating damage number at a world position. */
    public showDamage(world: THREE.Vector3, amount: number, kill = false) {
        if (this.damageNumbers.length > 22) return;
        const el = document.createElement('div');
        Object.assign(el.style, {
            position: 'absolute', transform: 'translate(-50%,-50%)', whiteSpace: 'nowrap',
            fontSize: kill ? '15px' : '12px',
            color: kill ? '#ff4d4d' : '#ffe28a',
            textShadow: '0 0 6px rgba(0,0,0,0.95)',
        });
        el.innerText = kill ? `${Math.round(amount)} ✕` : `${Math.round(amount)}`;
        this.damageLayer.appendChild(el);
        this.damageNumbers.push({ el, world: world.clone(), life: 1.0, rise: 0 });
    }

    // ── Per-frame ────────────────────────────────────────────────────────────

    public update(dt: number) {
        if (this.cooldown > 0) this.cooldown -= dt;

        // Recoil recovers toward zero; the renderer adds whatever is left.
        this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, 7 * dt));
        this.recoilYaw = THREE.MathUtils.lerp(this.recoilYaw, 0, Math.min(1, 7 * dt));
        this.bloom = Math.max(0, this.bloom - dt * 1.5);

        this.updateFov(dt);
        this.updateDamageNumbers(dt);

        if (!this.visible) return;

        this.scanTimer -= dt;
        if (this.scanTimer <= 0) { this.scanTimer = 0.06; this.acquireTarget(); }

        this.updateReticle(dt);
        if (this.hitFlash > 0) this.hitFlash -= dt;
        this.hitMark.style.color = this.hitWasKill ? '#ff4d4d' : '#ffffff';
        this.hitMark.style.opacity = `${Math.max(0, this.hitFlash / 0.18)}`;
    }

    private updateFov(dt: number) {
        const want = this.isAds ? ADS_FOV : HIP_FOV;
        const cam = this.host.camera;
        if (Math.abs(cam.fov - want) < 0.05) return;
        cam.fov = THREE.MathUtils.lerp(cam.fov, want, Math.min(1, 12 * dt));
        cam.updateProjectionMatrix();
    }

    /** Nearest thing inside a narrow cone down the camera axis. */
    private acquireTarget() {
        const cam = this.host.camera;
        const origin = cam.getWorldPosition(new THREE.Vector3());
        const dir = cam.getWorldDirection(new THREE.Vector3());

        this.scratch.length = 0;
        this.host.collectTargets(this.scratch);

        let best: AimTarget | null = null;
        let bestDot = 0.988;   // roughly a 9-degree cone
        for (const c of this.scratch) {
            const rel = c.pos.clone().add(new THREE.Vector3(0, 1.4, 0)).sub(origin);
            const dist = rel.length();
            if (dist > 320 || dist < 0.5) continue;
            const d = rel.divideScalar(dist).dot(dir);
            if (d > bestDot) { bestDot = d; best = c; }
        }
        this.target = best;
    }

    private updateReticle(dt: number) {
        const w = this.weapon;
        const wantGap = (this.isAds ? w.gap * 0.45 : w.gap) + this.bloom * 16;
        this.currentGap = THREE.MathUtils.lerp(this.currentGap, wantGap, Math.min(1, 14 * dt));
        const g = this.currentGap;

        // 0,1 vertical (above/below) · 2,3 horizontal (left/right)
        this.ticks[0].style.left = '0px';      this.ticks[0].style.top = `${-g}px`;
        this.ticks[1].style.left = '0px';      this.ticks[1].style.top = `${g}px`;
        this.ticks[2].style.left = `${-g}px`;  this.ticks[2].style.top = '0px';
        this.ticks[3].style.left = `${g}px`;   this.ticks[3].style.top = '0px';

        const hostile = !!this.target;
        const colour = hostile
            ? (this.target!.kind === 'villain' ? '#ff5c5c' : this.target!.kind === 'hero' ? '#7fe0ff' : '#ffcf5c')
            : '#eafcff';
        this.ticks.forEach(t => { t.style.background = colour; });
        this.dot.style.background = colour;
        this.dot.style.opacity = this.isAds ? '1' : '0.75';

        this.targetLabel.style.opacity = hostile ? '1' : '0';
        this.targetLabel.style.color = colour;
        if (hostile) this.targetLabel.innerText = this.target!.label;
    }

    private updateDamageNumbers(dt: number) {
        for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
            const d = this.damageNumbers[i];
            d.life -= dt;
            d.rise += dt * 14;

            const p = d.world.clone().add(new THREE.Vector3(0, 2, 0)).project(this.host.camera);
            if (p.z > 1 || d.life <= 0) {
                d.el.remove();
                this.damageNumbers.splice(i, 1);
                continue;
            }
            d.el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
            d.el.style.top = `${(p.y * -0.5 + 0.5) * window.innerHeight - d.rise}px`;
            d.el.style.opacity = `${Math.max(0, d.life)}`;
        }
    }
}
