import * as THREE from 'three';

/**
 * Everything the power set needs from the renderer, expressed structurally so
 * this module never imports Renderer (which would be a cycle).
 */
export interface PowerHost {
    scene: THREE.Scene;
    camera: THREE.Camera;
    characterMesh: THREE.Group | null;
    playerController: { body: any; setPosition(p: THREE.Vector3): void } | null;
    citizenData: { pos: THREE.Vector3; health: number; isDead: boolean; deathTimer: number; rot: number }[];
    vehicleData: { pos: THREE.Vector3; vel: THREE.Vector3; health: number; isDead: boolean }[];
    explodeAt(pos: THREE.Vector3): void;
    shake(amount: number): void;
    notify(msg: string, isError?: boolean): void;
    log(msg: string): void;
    /** Hit marker + floating damage number, so powers read as landing. */
    onDamage(pos: THREE.Vector3, amount: number, kill: boolean): void;
    /** Costumed NPCs are not in citizenData, so they take damage separately. */
    damageHeroes(centre: THREE.Vector3, radius: number, amount: number): { hits: number; kills: number };
    /** Full vehicle detonation: fireball, crowd casualties, chain reaction. */
    blowUpVehicle(v: any): void;
}

export interface PowerDef {
    key: string;
    name: string;
    /** Energy spent per activation, or per second while sustained. */
    cost: number;
    sustained: boolean;
    hint: string;
}

export const POWERS: PowerDef[] = [
    { key: 'KeyX', name: 'FLIGHT',         cost: 6,  sustained: true,  hint: 'X — toggle flight, Space/Ctrl for altitude' },
    { key: 'KeyZ', name: 'SONIC DASH',     cost: 18, sustained: false, hint: 'Z — blink forward at hypervelocity' },
    { key: 'KeyY', name: 'KINETIC BEAM',   cost: 26, sustained: false, hint: 'Y — energy beam from the eyes' },
    { key: 'KeyN', name: 'GROUND POUND',   cost: 30, sustained: false, hint: 'N — slam down from the air' },
    { key: 'KeyU', name: 'SUPER STRENGTH', cost: 22, sustained: false, hint: 'U — shockwave punch, hurls cars' },
    { key: 'KeyI', name: 'AEGIS SHIELD',   cost: 40, sustained: false, hint: 'I — 8s invulnerability bubble' },
];

const MAX_ENERGY = 100;

/**
 * The player's superhero power set.
 *
 * Powers draw on a shared energy pool that refills over time, so the fun stuff
 * is always available but cannot be spammed. Movement powers (flight, dash)
 * only publish state — PlayerMovement reads it and does the actual integration,
 * which keeps all velocity handling in one place.
 */
export class Superpowers {
    public energy = MAX_ENERGY;
    public isFlying = false;
    public shieldTimer = 0;
    /** Non-zero while a dash is in progress; PlayerMovement honours it. */
    public dashTimer = 0;
    public dashDir = new THREE.Vector3();
    /** Set while a ground pound is falling, cleared on impact. */
    public pounding = false;
    /** True once the player has picked a hero identity in the creator. */
    public enabled = false;

    private beams: { mesh: THREE.Object3D; life: number }[] = [];
    private shockwaves: { mesh: THREE.Mesh; life: number }[] = [];
    private shieldMesh: THREE.Mesh | null = null;
    private auraLight: THREE.PointLight;
    private flyBank = 0;

    constructor(private host: PowerHost) {
        this.auraLight = new THREE.PointLight(0x66ccff, 0, 60);
        host.scene.add(this.auraLight);
        this.setupInput();
    }

    private setupInput() {
        window.addEventListener('keydown', (e) => {
            if (!this.enabled || !this.host.characterMesh) return;
            switch (e.code) {
                case 'KeyX': this.toggleFlight(); break;
                case 'KeyZ': this.dash(); break;
                case 'KeyY': this.kineticBeam(); break;
                case 'KeyN': this.groundPound(); break;
                case 'KeyU': this.shockwavePunch(); break;
                case 'KeyI': this.aegisShield(); break;
            }
        });
    }

    private spend(cost: number): boolean {
        if (this.energy < cost) {
            this.host.notify('ENERGY DEPLETED', true);
            return false;
        }
        this.energy -= cost;
        return true;
    }

    private playerPos(): THREE.Vector3 {
        return this.host.characterMesh?.position.clone() ?? new THREE.Vector3();
    }

    private aim(): THREE.Vector3 {
        const d = new THREE.Vector3();
        this.host.camera.getWorldDirection(d);
        return d.normalize();
    }

    // ── Powers ───────────────────────────────────────────────────────────────

    public toggleFlight() {
        if (!this.isFlying && this.energy < 10) {
            this.host.notify('NOT ENOUGH ENERGY TO FLY', true);
            return;
        }
        this.isFlying = !this.isFlying;
        this.host.notify(this.isFlying ? '🦸 FLIGHT ENGAGED' : 'FLIGHT DISENGAGED');
        this.host.log(this.isFlying ? 'ANTI-GRAV HARNESS ONLINE.' : 'ANTI-GRAV HARNESS OFFLINE.');
    }

    public dash() {
        if (this.dashTimer > 0 || !this.spend(18)) return;
        this.dashDir.copy(this.aim());
        this.dashTimer = 0.28;
        this.host.shake(0.35);
        this.spawnSpeedTrail();
        this.host.notify('⚡ SONIC DASH');
    }

    /** Eye beam: a bright cylinder plus a swept damage test along its axis. */
    public kineticBeam() {
        if (!this.spend(26)) return;
        const origin = this.playerPos().add(new THREE.Vector3(0, 3.4, 0));
        const dir = this.aim();
        const LENGTH = 220, RADIUS = 4.5;

        const geo = new THREE.CylinderGeometry(0.5, 1.4, LENGTH, 10, 1, true);
        geo.rotateX(Math.PI / 2);
        geo.translate(0, 0, LENGTH / 2);
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            color: 0x8ef0ff, transparent: true, opacity: 0.85,
            blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        }));
        mesh.position.copy(origin);
        mesh.lookAt(origin.clone().add(dir));
        this.host.scene.add(mesh);
        this.beams.push({ mesh, life: 0.35 });

        let hits = 0;
        const hitAlong = (p: THREE.Vector3) => {
            const rel = p.clone().sub(origin);
            const along = rel.dot(dir);
            if (along < 0 || along > LENGTH) return false;
            return rel.sub(dir.clone().multiplyScalar(along)).length() < RADIUS;
        };
        for (const c of this.host.citizenData) {
            if (c.isDead || !hitAlong(c.pos)) continue;
            c.health -= 80;
            if (c.health <= 0) { c.isDead = true; c.deathTimer = 0; }
            this.host.onDamage(c.pos, 80, c.isDead);
            hits++;
        }
        for (const v of this.host.vehicleData) {
            if (v.isDead || !hitAlong(v.pos)) continue;
            v.health -= 120;
            if (v.health <= 0) this.host.blowUpVehicle(v);
            this.host.onDamage(v.pos, 120, v.isDead);
            hits++;
        }
        // Sweep the beam across any capes standing in it.
        for (let step = 20; step < LENGTH; step += 20) {
            const p = origin.clone().addScaledVector(dir, step);
            const caped = this.host.damageHeroes(p, RADIUS + 2, 70);
            if (caped.hits > 0) { this.host.onDamage(p, 70, caped.kills > 0); hits += caped.hits; }
        }

        this.host.shake(0.4);
        this.host.log(`KINETIC BEAM FIRED — ${hits} TARGET(S) STRUCK`);
    }

    /** Only usable in the air: drops the player and detonates on landing. */
    public groundPound() {
        if (!this.host.playerController) return;
        const t = this.host.playerController.body.translation();
        if (t.y < 8) { this.host.notify('GET AIRBORNE FIRST', true); return; }
        if (!this.spend(30)) return;
        this.pounding = true;
        this.isFlying = false;
        this.host.playerController.body.setLinvel({ x: 0, y: -110, z: 0 }, true);
        this.host.notify('💥 GROUND POUND');
    }

    /** Radial shockwave that damages crowds and hurls vehicles outward. */
    public shockwavePunch(radius = 30, power = 1) {
        if (!this.spend(22)) return;
        this.detonate(this.playerPos(), radius, power);
        this.host.notify('👊 SHOCKWAVE');
    }

    public aegisShield() {
        if (this.shieldTimer > 0) { this.host.notify('SHIELD ALREADY ACTIVE'); return; }
        if (!this.spend(40)) return;
        this.shieldTimer = 8;
        if (!this.shieldMesh) {
            const geo = new THREE.SphereGeometry(4.2, 20, 16);
            this.shieldMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                color: 0x66ffdd, transparent: true, opacity: 0.22,
                blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
            }));
            this.host.scene.add(this.shieldMesh);
        }
        this.shieldMesh.visible = true;
        this.host.notify('🛡 AEGIS SHIELD — 8s');
    }

    /** True while the player should ignore incoming damage. */
    public get isInvulnerable(): boolean { return this.shieldTimer > 0; }

    // ── Shared effects ───────────────────────────────────────────────────────

    /** Expanding ring plus radial damage and knockback. */
    private detonate(centre: THREE.Vector3, radius: number, power: number) {
        const ringGeo = new THREE.RingGeometry(1, 2.2, 40);
        ringGeo.rotateX(-Math.PI / 2);
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
            color: 0xfff0a8, transparent: true, opacity: 0.9,
            blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        }));
        ring.position.set(centre.x, centre.y + 0.5, centre.z);
        (ring as any).targetScale = radius;
        this.host.scene.add(ring);
        this.shockwaves.push({ mesh: ring, life: 0.6 });

        for (const c of this.host.citizenData) {
            if (c.isDead) continue;
            const d = c.pos.distanceTo(centre);
            if (d > radius) continue;
            const falloff = 1 - d / radius;
            const dmg = 90 * power * falloff;
            c.health -= dmg;
            const push = c.pos.clone().sub(centre).setY(0).normalize().multiplyScalar(14 * falloff * power);
            c.pos.add(push);
            c.rot += Math.PI;
            if (c.health <= 0) { c.isDead = true; c.deathTimer = 0; }
            this.host.onDamage(c.pos, dmg, c.isDead);
        }

        // Heroes and villains live in their own system, so hit them explicitly —
        // otherwise punching a villain does nothing at all.
        const caped = this.host.damageHeroes(centre, radius * 1.2, 110 * power);
        if (caped.hits > 0) this.host.onDamage(centre, 110 * power, caped.kills > 0);
        for (const v of this.host.vehicleData) {
            if (v.isDead) continue;
            const d = v.pos.distanceTo(centre);
            if (d > radius * 1.4) continue;
            const falloff = 1 - d / (radius * 1.4);
            v.health -= 140 * power * falloff;
            const push = v.pos.clone().sub(centre).setY(0).normalize().multiplyScalar(50 * falloff * power);
            v.vel.add(push);
            if (v.health <= 0) this.host.blowUpVehicle(v);
        }
        this.host.shake(0.8 * power);
    }

    private spawnSpeedTrail() {
        const pos = this.playerPos();
        const COUNT = 30;
        const positions = new Float32Array(COUNT * 3);
        for (let i = 0; i < COUNT; i++) {
            positions[i * 3] = pos.x + (Math.random() - 0.5) * 3;
            positions[i * 3 + 1] = pos.y + Math.random() * 4;
            positions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 3;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mesh = new THREE.Points(geo, new THREE.PointsMaterial({
            color: 0x9fe8ff, size: 0.9, transparent: true, opacity: 0.9,
            blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        this.host.scene.add(mesh);
        // Same fade-and-dispose lifetime as beams, so reuse that list.
        this.beams.push({ mesh, life: 0.5 });
    }

    // ── Per-frame ────────────────────────────────────────────────────────────

    public update(dt: number) {
        // Energy economy: flight burns fuel, everything else refills it.
        if (this.isFlying) {
            this.energy -= 6 * dt;
            if (this.energy <= 0) {
                this.energy = 0;
                this.isFlying = false;
                this.host.notify('FLIGHT CUT — ENERGY EMPTY', true);
            }
        } else {
            this.energy = Math.min(MAX_ENERGY, this.energy + 11 * dt);
        }

        if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);

        // Ground pound lands
        if (this.pounding && this.host.playerController) {
            const t = this.host.playerController.body.translation();
            const v = this.host.playerController.body.linvel();
            if (t.y < 4 || Math.abs(v.y) < 2) {
                this.pounding = false;
                this.detonate(new THREE.Vector3(t.x, Math.max(0, t.y - 2), t.z), 55, 1.8);
                this.host.explodeAt(new THREE.Vector3(t.x, t.y, t.z));
            }
        }

        // Shield bubble
        if (this.shieldTimer > 0) {
            this.shieldTimer -= dt;
            if (this.shieldMesh) {
                this.shieldMesh.position.copy(this.playerPos()).add(new THREE.Vector3(0, 2, 0));
                const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.05;
                this.shieldMesh.scale.setScalar(pulse);
                (this.shieldMesh.material as THREE.MeshBasicMaterial).opacity =
                    this.shieldTimer < 1.5 ? 0.22 * (this.shieldTimer / 1.5) : 0.22;
                if (this.shieldTimer <= 0) this.shieldMesh.visible = false;
            }
        }

        // Flight aura light, plus a little banking on the model
        const aura = this.isFlying ? 24 : this.shieldTimer > 0 ? 12 : 0;
        this.auraLight.intensity = THREE.MathUtils.lerp(this.auraLight.intensity, aura, 0.15);
        this.auraLight.color.setHex(this.isFlying ? 0x66ccff : 0x66ffdd);
        if (this.host.characterMesh) {
            this.auraLight.position.copy(this.host.characterMesh.position).add(new THREE.Vector3(0, 2.5, 0));
            const targetBank = this.isFlying ? 0.22 : 0;
            this.flyBank = THREE.MathUtils.lerp(this.flyBank, targetBank, 4 * dt);
            this.host.characterMesh.rotation.x = this.flyBank;
        }

        this.fadeBeams(dt);
        this.fadeRings(dt);
        this.updateHud();
    }

    private fadeBeams(dt: number) {
        for (let i = this.beams.length - 1; i >= 0; i--) {
            const b = this.beams[i];
            b.life -= dt;
            const mat = (b.mesh as THREE.Mesh).material as THREE.Material & { opacity: number };
            mat.opacity = Math.max(0, b.life / 0.5) * 0.85;
            if (b.life <= 0) {
                this.host.scene.remove(b.mesh);
                (b.mesh as THREE.Mesh).geometry.dispose();
                this.beams.splice(i, 1);
            }
        }
    }

    private fadeRings(dt: number) {
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const s = this.shockwaves[i];
            s.life -= dt;
            const t = 1 - s.life / 0.6;
            s.mesh.scale.setScalar(1 + t * ((s.mesh as any).targetScale ?? 30));
            (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t) * 0.9;
            if (s.life <= 0) {
                this.host.scene.remove(s.mesh);
                s.mesh.geometry.dispose();
                this.shockwaves.splice(i, 1);
            }
        }
    }

    private updateHud() {
        const fill = document.getElementById('power-bar-fill');
        if (fill) {
            fill.style.width = `${(this.energy / MAX_ENERGY) * 100}%`;
            fill.style.background = this.energy < 25
                ? 'linear-gradient(90deg,#ff4444,#ff8844)'
                : 'linear-gradient(90deg,#00e5ff,#b06bff)';
        }
        const state = document.getElementById('power-state');
        if (state) {
            const modes: string[] = [];
            if (this.isFlying) modes.push('FLIGHT');
            if (this.shieldTimer > 0) modes.push(`SHIELD ${this.shieldTimer.toFixed(1)}s`);
            if (this.dashTimer > 0) modes.push('DASH');
            state.innerText = modes.length ? modes.join(' · ') : 'READY';
        }
    }
}
