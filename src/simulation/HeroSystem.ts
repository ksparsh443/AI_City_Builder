import * as THREE from 'three';
import { HeroBuilder, HERO_ROSTER, HeroProfile } from '../rendering/HeroBuilder';
import { WORLD } from '../world/WorldConfig';

type HeroState = 'patrol' | 'hunt' | 'duel' | 'down';

interface HeroAgent {
    profile: HeroProfile;
    mesh: THREE.Mesh;
    aura: THREE.Mesh;
    label: HTMLElement;
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    heading: number;
    state: HeroState;
    health: number;
    /** Index into `agents` of the current opponent, or -1. */
    target: number;
    attackCooldown: number;
    respawnTimer: number;
    patrolPoint: THREE.Vector3;
}

/** Bystander shape the system reads — matches Renderer.citizenData entries. */
interface Bystander { pos: THREE.Vector3; health: number; isDead: boolean; }

/**
 * Costumed NPCs.
 *
 * Heroes patrol the skyline and hunt villains; villains harass the crowd and
 * fight back. The result is a running super-brawl the player can watch, join,
 * or get caught in the middle of. Each roster entry is a single named
 * individual — that reads far better than an anonymous crowd of capes.
 */
export class HeroSystem {
    private agents: HeroAgent[] = [];
    private bolts: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; villain: boolean; owner: number }[] = [];
    private labelLayer: HTMLElement;

    constructor(
        private scene: THREE.Scene,
        private camera: THREE.Camera,
        private onEvent: (msg: string) => void,
    ) {
        this.labelLayer = this.createLabelLayer();
        HERO_ROSTER.forEach(p => this.spawn(p));
    }

    private createLabelLayer(): HTMLElement {
        let layer = document.getElementById('hero-labels');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'hero-labels';
            Object.assign(layer.style, {
                position: 'fixed', inset: '0', pointerEvents: 'none',
                overflow: 'hidden', zIndex: '2400', fontFamily: "'Silkscreen', monospace",
            });
            document.body.appendChild(layer);
        }
        return layer;
    }

    private spawn(profile: HeroProfile) {
        const flying = profile.flyHeight > 0;
        const geo = HeroBuilder.createHero(profile, flying);
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.25,
            emissive: new THREE.Color(profile.accent).multiplyScalar(0.12),
        }));
        mesh.castShadow = true;
        mesh.scale.setScalar(1.35);   // heroes stand taller than citizens
        this.scene.add(mesh);

        const aura = new THREE.Mesh(HeroBuilder.createAura(), new THREE.MeshBasicMaterial({
            color: profile.accent, transparent: true, opacity: 0.16,
            blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
        }));
        aura.scale.setScalar(1.35);
        this.scene.add(aura);

        const label = document.createElement('div');
        Object.assign(label.style, {
            position: 'absolute', transform: 'translate(-50%,-100%)', whiteSpace: 'nowrap',
            fontSize: '10px', padding: '2px 7px', borderRadius: '4px', display: 'none',
            background: 'rgba(0,0,0,0.72)',
            color: profile.villain ? '#ff8080' : '#9fe8ff',
            border: `1px solid ${profile.villain ? '#ff3b3b' : '#4fd8ff'}`,
            textShadow: '0 0 6px rgba(0,0,0,0.9)',
        });
        label.innerHTML = `${profile.villain ? '☠' : '★'} ${profile.name}`;
        this.labelLayer.appendChild(label);

        const patrol = this.randomPatrolPoint();
        this.agents.push({
            profile, mesh, aura, label,
            pos: new THREE.Vector3(patrol.x, profile.flyHeight, patrol.z),
            vel: new THREE.Vector3(),
            heading: Math.random() * Math.PI * 2,
            state: 'patrol',
            health: profile.health,
            target: -1,
            attackCooldown: Math.random() * 2,
            respawnTimer: 0,
            patrolPoint: patrol,
        });
    }

    /**
     * Drop a wave of villains near a point (Phase 15).
     *
     * Used by the cyberattack event: choosing to defend the facility yourself
     * spawns real, killable attackers at the player rather than resolving the
     * crisis with a dice roll. They are drawn from the existing villain roster,
     * so they behave exactly like the ones already in the world.
     */
    public spawnHostiles(count: number, near: THREE.Vector3) {
        const villains = HERO_ROSTER.filter(p => p.villain);
        if (!villains.length) return;

        for (let i = 0; i < count; i++) {
            const profile = villains[i % villains.length];
            this.spawn(profile);
            const agent = this.agents[this.agents.length - 1];
            // Ring them around the player so the fight starts immediately
            // instead of after a two-minute walk across the city.
            const angle = (i / count) * Math.PI * 2;
            const radius = 55 + Math.random() * 45;
            agent.pos.set(
                near.x + Math.cos(angle) * radius,
                profile.flyHeight,
                near.z + Math.sin(angle) * radius);
            agent.patrolPoint.set(near.x, 0, near.z);
            agent.state = 'patrol';
        }
        this.onEvent(`${count} HOSTILES INBOUND — DEFEND THE FACILITY`);
    }

    private randomPatrolPoint(): THREE.Vector3 {
        const r = WORLD.CITY_HALF * 0.85;
        return new THREE.Vector3((Math.random() - 0.5) * 2 * r, 0, (Math.random() - 0.5) * 2 * r);
    }

    // ── Public queries used by the renderer, radar and map ───────────────────

    public forEachAgent(fn: (x: number, z: number, villain: boolean, down: boolean, name: string) => void) {
        for (const a of this.agents) fn(a.pos.x, a.pos.z, a.profile.villain, a.state === 'down', a.profile.name);
    }

    /**
     * Live agents as full 3D positions, for aiming. `forEachAgent` only yields
     * x/z, which is fine for a top-down radar but useless for putting a reticle
     * on a hero cruising 100 units overhead.
     */
    public forEachTarget(fn: (pos: THREE.Vector3, villain: boolean, name: string) => void) {
        for (const a of this.agents) {
            if (a.state === 'down') continue;
            fn(a.pos, a.profile.villain, a.profile.name);
        }
    }

    public get villainsActive(): number {
        return this.agents.filter(a => a.profile.villain && a.state !== 'down').length;
    }

    public get heroesActive(): number {
        return this.agents.filter(a => !a.profile.villain && a.state !== 'down').length;
    }

    /**
     * Apply area damage from the player — powers, rockets, explosions.
     * Reports kills separately so the aim system can show a kill marker.
     */
    public damageArea(centre: THREE.Vector3, radius: number, amount: number): { hits: number; kills: number } {
        let hits = 0, kills = 0;
        for (let i = 0; i < this.agents.length; i++) {
            const a = this.agents[i];
            if (a.state === 'down') continue;
            if (a.pos.distanceTo(centre) > radius) continue;
            if (this.hurt(i, amount, true)) kills++;
            hits++;
        }
        return { hits, kills };
    }

    /** Returns true when this blow put the agent down. */
    private hurt(index: number, amount: number, byPlayer: boolean): boolean {
        const a = this.agents[index];
        a.health -= amount;
        if (a.health > 0) return false;
        a.state = 'down';
        a.respawnTimer = a.profile.villain ? 22 : 16;
        a.mesh.visible = false;
        a.aura.visible = false;
        a.label.style.display = 'none';
        const who = byPlayer ? 'YOU' : 'A RIVAL';
        this.onEvent(a.profile.villain
            ? `<span style="color:#7CFC9B;">[HERO NET] ${a.profile.name} NEUTRALISED BY ${who}</span>`
            : `<span style="color:#ff8080;">[HERO NET] ${a.profile.name} IS DOWN</span>`);
        return true;
    }

    // ── Simulation ───────────────────────────────────────────────────────────

    public update(dt: number, playerPos: THREE.Vector3, citizens: Bystander[]) {
        for (let i = 0; i < this.agents.length; i++) {
            const a = this.agents[i];

            if (a.state === 'down') {
                a.respawnTimer -= dt;
                if (a.respawnTimer <= 0) this.respawn(a);
                continue;
            }

            this.pickTarget(i, playerPos);
            this.steer(a, dt, citizens);
            this.tryAttack(i, dt, citizens);
            this.place(a, dt);
        }

        this.updateBolts(dt);
        this.updateLabels();
    }

    private respawn(a: HeroAgent) {
        a.health = a.profile.health;
        a.state = 'patrol';
        a.patrolPoint = this.randomPatrolPoint();
        a.pos.set(a.patrolPoint.x, a.profile.flyHeight, a.patrolPoint.z);
        a.target = -1;
        a.mesh.visible = true;
        a.aura.visible = true;
        this.onEvent(`<span style="color:#9fe8ff;">[HERO NET] ${a.profile.name} RETURNS TO THE FIELD</span>`);
    }

    /** Heroes chase the nearest live villain; villains chase the nearest hero. */
    private pickTarget(index: number, playerPos: THREE.Vector3) {
        const a = this.agents[index];
        let best = -1, bestD = a.profile.villain ? 900 : 1400;
        for (let j = 0; j < this.agents.length; j++) {
            if (j === index) continue;
            const b = this.agents[j];
            if (b.state === 'down' || b.profile.villain === a.profile.villain) continue;
            const d = a.pos.distanceTo(b.pos);
            if (d < bestD) { bestD = d; best = j; }
        }
        a.target = best;

        if (best >= 0) {
            a.state = bestD < 26 ? 'duel' : 'hunt';
        } else {
            a.state = 'patrol';
            // Villains that cannot find a hero drift toward the player instead.
            if (a.profile.villain && a.pos.distanceTo(playerPos) < 420) {
                a.patrolPoint.set(playerPos.x, 0, playerPos.z);
            }
        }
    }

    private steer(a: HeroAgent, dt: number, citizens: Bystander[]) {
        const goal = new THREE.Vector3();

        if (a.target >= 0) {
            goal.copy(this.agents[a.target].pos);
        } else if (a.profile.villain) {
            // Terrorise the nearest bystander
            let nearest: THREE.Vector3 | null = null, nd = 300;
            for (const c of citizens) {
                if (c.isDead) continue;
                const d = c.pos.distanceTo(a.pos);
                if (d < nd) { nd = d; nearest = c.pos; }
            }
            goal.copy(nearest ?? a.patrolPoint);
        } else {
            if (a.pos.distanceTo(a.patrolPoint) < 40) a.patrolPoint = this.randomPatrolPoint();
            goal.copy(a.patrolPoint);
        }

        // Fliers hold altitude above their goal; ground types stay on the deck.
        goal.y = a.profile.flyHeight > 0
            ? a.profile.flyHeight + Math.sin(performance.now() * 0.0006 + a.pos.x) * 8
            : 0;

        const toGoal = goal.clone().sub(a.pos);
        const dist = toGoal.length();
        // Duelling combatants circle rather than colliding with their opponent.
        if (a.state === 'duel' && dist < 22) {
            const tangent = new THREE.Vector3(-toGoal.z, 0, toGoal.x).normalize();
            toGoal.addScaledVector(tangent, 26).setLength(a.profile.speed);
        } else if (dist > 0.001) {
            toGoal.setLength(a.profile.speed);
        }

        a.vel.lerp(toGoal, Math.min(1, 2.2 * dt));
        a.pos.addScaledVector(a.vel, dt);

        // Keep everyone over the island, and ground-bound types on the ground.
        const limit = WORLD.CITY_HALF + 300;
        a.pos.x = THREE.MathUtils.clamp(a.pos.x, -limit, limit);
        a.pos.z = THREE.MathUtils.clamp(a.pos.z, -limit, limit);
        if (a.profile.flyHeight === 0) a.pos.y = 0;
        else a.pos.y = Math.max(12, a.pos.y);

        if (a.vel.lengthSq() > 0.5) a.heading = Math.atan2(a.vel.x, a.vel.z);
    }

    private tryAttack(index: number, dt: number, citizens: Bystander[]) {
        const a = this.agents[index];
        a.attackCooldown -= dt;
        if (a.attackCooldown > 0) return;

        if (a.target >= 0 && a.state === 'duel') {
            a.attackCooldown = 0.7 + Math.random() * 0.6;
            this.fireBolt(index, this.agents[a.target].pos);
            return;
        }

        // Villains with no opponent take it out on the crowd.
        if (a.profile.villain) {
            for (const c of citizens) {
                if (c.isDead || c.pos.distanceTo(a.pos) > 22) continue;
                a.attackCooldown = 1.6;
                c.health -= 45;
                if (c.health <= 0) c.isDead = true;
                this.fireBolt(index, c.pos);
                return;
            }
        }
        a.attackCooldown = 0.5;
    }

    private fireBolt(ownerIndex: number, target: THREE.Vector3) {
        const a = this.agents[ownerIndex];
        const from = a.pos.clone().add(new THREE.Vector3(0, 3.4, 0));
        const dir = target.clone().add(new THREE.Vector3(0, 2, 0)).sub(from).normalize();

        const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.75, 8, 6),
            new THREE.MeshBasicMaterial({
                color: a.profile.accent, transparent: true, opacity: 0.95,
                blending: THREE.AdditiveBlending, depthWrite: false,
            }),
        );
        mesh.position.copy(from);
        this.scene.add(mesh);
        this.bolts.push({
            mesh, vel: dir.multiplyScalar(130), life: 2.2,
            villain: a.profile.villain, owner: ownerIndex,
        });
    }

    private updateBolts(dt: number) {
        for (let i = this.bolts.length - 1; i >= 0; i--) {
            const b = this.bolts[i];
            b.life -= dt;
            b.mesh.position.addScaledVector(b.vel, dt);

            let spent = b.life <= 0 || b.mesh.position.y < 0;
            if (!spent) {
                for (let j = 0; j < this.agents.length; j++) {
                    const a = this.agents[j];
                    if (j === b.owner || a.state === 'down') continue;
                    if (a.profile.villain === b.villain) continue;
                    if (b.mesh.position.distanceTo(a.pos.clone().add(new THREE.Vector3(0, 2.5, 0))) > 4) continue;
                    this.hurt(j, 55, false);
                    spent = true;
                    break;
                }
            }

            if (spent) {
                this.scene.remove(b.mesh);
                b.mesh.geometry.dispose();
                this.bolts.splice(i, 1);
            }
        }
    }

    /** Position the visible mesh and aura for one agent. */
    private place(a: HeroAgent, dt: number) {
        a.mesh.position.copy(a.pos);
        a.mesh.rotation.y = a.heading;
        // Fliers pitch into their direction of travel; brawlers stay upright.
        if (a.profile.flyHeight > 0) {
            const speed = a.vel.length() / a.profile.speed;
            a.mesh.rotation.x = THREE.MathUtils.lerp(a.mesh.rotation.x, -0.35 * speed, 4 * dt);
        }
        a.aura.position.copy(a.pos);
        const pulse = 1.35 + Math.sin(performance.now() * 0.004 + a.pos.z) * 0.06;
        a.aura.scale.setScalar(pulse);
        (a.aura.material as THREE.MeshBasicMaterial).opacity = a.state === 'duel' ? 0.32 : 0.16;
    }

    private updateLabels() {
        const camPos = new THREE.Vector3();
        this.camera.getWorldPosition(camPos);

        for (const a of this.agents) {
            if (a.state === 'down') { a.label.style.display = 'none'; continue; }
            const dist = a.pos.distanceTo(camPos);
            if (dist > 500) { a.label.style.display = 'none'; continue; }

            const p = a.pos.clone().add(new THREE.Vector3(0, 6.5, 0)).project(this.camera);
            if (p.z > 1) { a.label.style.display = 'none'; continue; }

            a.label.style.display = 'block';
            a.label.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
            a.label.style.top = `${(p.y * -0.5 + 0.5) * window.innerHeight}px`;
            a.label.style.opacity = `${THREE.MathUtils.clamp(1 - dist / 500, 0.25, 1)}`;
        }
    }
}
