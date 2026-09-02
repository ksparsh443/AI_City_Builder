import * as THREE from 'three';
import { BoatBuilder, BOAT_SPECS, BoatKind, BoatSpec } from '../rendering/BoatBuilder';
import { WaterSystem } from '../rendering/WaterSystem';
import { WORLD, cheb, isWater } from '../world/WorldConfig';

interface Boat {
    kind: BoatKind;
    spec: BoatSpec;
    pos: THREE.Vector3;
    heading: number;
    targetHeading: number;
    speed: number;
    wanderTimer: number;
    /** Index within this kind's InstancedMesh. */
    slot: number;
}

/** How many of each hull sail the bay. */
const FLEET: Record<BoatKind, number> = {
    speedboat: 16,
    jetski: 10,
    yacht: 4,
    trawler: 6,
    policeboat: 3,
};

/**
 * The boat fleet: NPC traffic on the water plus the hull the player is driving.
 *
 * Boats ride the live wave surface from WaterSystem — height, pitch and roll are
 * all sampled from it, so they visibly rise and fall with the swell instead of
 * sliding along a flat plane.
 */
export class BoatSystem {
    private boats: Boat[] = [];
    private meshes = new Map<BoatKind, THREE.InstancedMesh>();
    private dummy = new THREE.Object3D();

    /** Index into `boats` of the hull the player is driving, or -1 on foot. */
    public playerBoat = -1;

    private wakeParticles: { mesh: THREE.Points; life: number }[] = [];
    private wakeTimer = 0;
    private keys = { forward: false, back: false, left: false, right: false, boost: false };

    constructor(private scene: THREE.Scene, private water: WaterSystem) {
        this.buildFleet();
        this.setupInput();
    }

    private setupInput() {
        const set = (code: string, down: boolean) => {
            switch (code) {
                case 'KeyW': this.keys.forward = down; break;
                case 'KeyS': this.keys.back = down; break;
                case 'KeyA': this.keys.left = down; break;
                case 'KeyD': this.keys.right = down; break;
                case 'ShiftLeft': this.keys.boost = down; break;
            }
        };
        window.addEventListener('keydown', e => set(e.code, true));
        window.addEventListener('keyup', e => set(e.code, false));
    }

    private buildFleet() {
        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, metalness: 0.35, roughness: 0.45,
        });

        (Object.keys(FLEET) as BoatKind[]).forEach(kind => {
            const count = FLEET[kind];
            const mesh = new THREE.InstancedMesh(BoatBuilder.create(kind), mat, count);
            mesh.castShadow = true;
            mesh.frustumCulled = false;
            mesh.count = count;
            this.meshes.set(kind, mesh);
            this.scene.add(mesh);

            for (let i = 0; i < count; i++) {
                const spec = BOAT_SPECS[kind];
                const pos = this.randomWaterPoint(kind === 'yacht' || kind === 'trawler');
                const heading = Math.random() * Math.PI * 2;
                this.boats.push({
                    kind, spec, pos, heading, targetHeading: heading,
                    speed: spec.topSpeed * (0.25 + Math.random() * 0.35),
                    wanderTimer: Math.random() * 6,
                    slot: i,
                });
            }
        });
    }

    /** A random point in the navigable ring; big hulls stay in deeper water. */
    private randomWaterPoint(deepOnly: boolean): THREE.Vector3 {
        const inner = deepOnly ? WORLD.COAST_END + 400 : WORLD.SHORE + 120;
        const outer = WORLD.MOUNT_START - 250;
        const c = inner + Math.random() * (outer - inner);
        const s = Math.random() * 4, side = Math.floor(s), f = s - side;
        let x = 0, z = 0;
        switch (side) {
            case 0: x = -c + 2 * c * f; z = -c; break;
            case 1: x = c; z = -c + 2 * c * f; break;
            case 2: x = c - 2 * c * f; z = c; break;
            default: x = -c; z = c - 2 * c * f; break;
        }
        return new THREE.Vector3(x, WORLD.SEA_LEVEL, z);
    }

    /** Nearest boardable hull within range, or -1. */
    public findNearest(playerPos: THREE.Vector3, range = 45): number {
        let best = -1, bestD = range;
        for (let i = 0; i < this.boats.length; i++) {
            const d = this.boats[i].pos.distanceTo(playerPos);
            if (d < bestD) { bestD = d; best = i; }
        }
        return best;
    }

    /** Deck position the player should be pinned to while aboard. */
    public deckPosition(index: number): THREE.Vector3 | null {
        const b = this.boats[index];
        if (!b) return null;
        return new THREE.Vector3(
            b.pos.x,
            this.water.getWaveHeight(b.pos.x, b.pos.z) + b.spec.deckOffset * b.spec.scale * 0.5,
            b.pos.z,
        );
    }

    /** Label of the boat the player is on, or null. */
    public get currentLabel(): string | null {
        return this.playerBoat >= 0 ? this.boats[this.playerBoat].spec.label : null;
    }

    /** Speed of the player's boat, for the HUD. */
    public get currentSpeed(): number {
        return this.playerBoat >= 0 ? Math.abs(this.boats[this.playerBoat].speed) : 0;
    }

    /**
     * Board the nearest hull. Returns the label of the boat boarded, or null if
     * nothing was close enough.
     */
    public board(playerPos: THREE.Vector3): string | null {
        const idx = this.findNearest(playerPos);
        if (idx < 0) return null;
        this.playerBoat = idx;
        this.boats[idx].speed = 0;
        return this.boats[idx].spec.label;
    }

    public disembark() { this.playerBoat = -1; }

    /**
     * Move a hull of the given kind next to the player and return its index.
     * Reuses the furthest-away hull rather than growing the instance buffer,
     * which would need a mesh rebuild.
     */
    public spawnAt(kind: BoatKind, x: number, z: number): number {
        let victim = -1, bestD = -1;
        for (let i = 0; i < this.boats.length; i++) {
            if (this.boats[i].kind !== kind) continue;
            const d = (this.boats[i].pos.x - x) ** 2 + (this.boats[i].pos.z - z) ** 2;
            if (d > bestD) { bestD = d; victim = i; }
        }
        if (victim < 0) return -1;
        this.boats[victim].pos.set(x, WORLD.SEA_LEVEL, z);
        this.boats[victim].speed = 0;
        return victim;
    }

    public update(dt: number, playerPos: THREE.Vector3, camYaw: number) {
        for (let i = 0; i < this.boats.length; i++) {
            const b = this.boats[i];
            if (i === this.playerBoat) this.drivePlayerBoat(b, dt, camYaw);
            else this.driveAI(b, dt);
            this.placeHull(b);
        }

        this.meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; });
        this.updateWakes(dt, playerPos);
    }

    private driveAI(b: Boat, dt: number) {
        b.wanderTimer -= dt;
        if (b.wanderTimer <= 0) {
            b.wanderTimer = 4 + Math.random() * 8;
            b.targetHeading = b.heading + (Math.random() - 0.5) * 1.6;
        }

        // Steer back into open water before running aground or leaving the map.
        const ahead = 140;
        const px = b.pos.x + Math.sin(b.heading) * ahead;
        const pz = b.pos.z + Math.cos(b.heading) * ahead;
        if (!isWater(px, pz)) {
            const c = cheb(b.pos.x, b.pos.z);
            const towardShore = Math.atan2(-b.pos.x, -b.pos.z);
            // Too close to the island → head out; too far → head back in.
            b.targetHeading = c < (WORLD.SHORE + WORLD.MOUNT_START) / 2
                ? towardShore + Math.PI
                : towardShore;
        }

        const diff = Math.atan2(Math.sin(b.targetHeading - b.heading), Math.cos(b.targetHeading - b.heading));
        b.heading += THREE.MathUtils.clamp(diff, -b.spec.turnRate * dt, b.spec.turnRate * dt);
        b.speed = THREE.MathUtils.lerp(b.speed, b.spec.topSpeed * 0.45, 0.6 * dt);
        b.pos.x += Math.sin(b.heading) * b.speed * dt;
        b.pos.z += Math.cos(b.heading) * b.speed * dt;
    }

    private drivePlayerBoat(b: Boat, dt: number, camYaw: number) {
        const turn = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
        b.heading += turn * b.spec.turnRate * dt;

        const top = b.spec.topSpeed * (this.keys.boost ? 1.35 : 1);
        const target = this.keys.forward ? top : this.keys.back ? -top * 0.35 : 0;
        // Hulls coast: accelerate briskly, decelerate slowly.
        const rate = Math.abs(target) > Math.abs(b.speed) ? 1.1 : 0.55;
        b.speed = THREE.MathUtils.lerp(b.speed, target, rate * dt);

        const nx = b.pos.x + Math.sin(b.heading) * b.speed * dt;
        const nz = b.pos.z + Math.cos(b.heading) * b.speed * dt;
        // Beach the boat instead of sailing it onto land.
        if (isWater(nx, nz)) { b.pos.x = nx; b.pos.z = nz; }
        else { b.speed *= 0.25; }

        // A drifting boat slowly lines up with the camera, so pulling out of a
        // berth after boarding does not need a three-point turn.
        if (Math.abs(b.speed) < 0.5 && !this.keys.forward && !this.keys.back) {
            const diff = Math.atan2(Math.sin(camYaw - b.heading), Math.cos(camYaw - b.heading));
            b.heading += diff * 0.6 * dt;
        }
    }

    /** Sit the hull on the swell, matching pitch and roll to the wave slope. */
    private placeHull(b: Boat) {
        const mesh = this.meshes.get(b.kind);
        if (!mesh) return;
        const s = b.spec.scale;
        const half = 4 * s;

        const y = this.water.getWaveHeight(b.pos.x, b.pos.z);
        const fx = b.pos.x + Math.sin(b.heading) * half, fz = b.pos.z + Math.cos(b.heading) * half;
        const bx = b.pos.x - Math.sin(b.heading) * half, bz = b.pos.z - Math.cos(b.heading) * half;
        const rx = b.pos.x + Math.cos(b.heading) * half * 0.5, rz = b.pos.z - Math.sin(b.heading) * half * 0.5;
        const lx = b.pos.x - Math.cos(b.heading) * half * 0.5, lz = b.pos.z + Math.sin(b.heading) * half * 0.5;

        const pitch = Math.atan2(this.water.getWaveHeight(fx, fz) - this.water.getWaveHeight(bx, bz), half * 2);
        const roll = Math.atan2(this.water.getWaveHeight(rx, rz) - this.water.getWaveHeight(lx, lz), half);
        // Planing hulls lift their bow at speed.
        const plane = -(b.speed / b.spec.topSpeed) * 0.12;

        this.dummy.position.set(b.pos.x, y, b.pos.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.rotateY(b.heading);
        this.dummy.rotateX(-pitch + plane);
        this.dummy.rotateZ(roll);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(b.slot, this.dummy.matrix);
    }

    /** Foamy spray behind hulls moving at speed, capped so it stays cheap. */
    private updateWakes(dt: number, playerPos: THREE.Vector3) {
        this.wakeTimer -= dt;
        if (this.wakeTimer <= 0 && this.wakeParticles.length < 24) {
            this.wakeTimer = 0.09;
            for (const b of this.boats) {
                if (Math.abs(b.speed) < b.spec.topSpeed * 0.35) continue;
                if (b.pos.distanceTo(playerPos) > 900) continue;
                this.spawnWake(b);
                if (this.wakeParticles.length >= 24) break;
            }
        }

        for (let i = this.wakeParticles.length - 1; i >= 0; i--) {
            const w = this.wakeParticles[i];
            w.life -= dt;
            const mat = w.mesh.material as THREE.PointsMaterial;
            mat.opacity = Math.max(0, w.life / 1.2) * 0.8;
            w.mesh.scale.setScalar(1 + (1.2 - w.life) * 1.6);
            if (w.life <= 0) {
                this.scene.remove(w.mesh);
                w.mesh.geometry.dispose();
                this.wakeParticles.splice(i, 1);
            }
        }
    }

    private spawnWake(b: Boat) {
        const COUNT = 14;
        const positions = new Float32Array(COUNT * 3);
        const stern = b.spec.scale * 4;
        for (let i = 0; i < COUNT; i++) {
            const spread = (Math.random() - 0.5) * b.spec.scale * 3;
            positions[i * 3] = b.pos.x - Math.sin(b.heading) * stern + Math.cos(b.heading) * spread;
            positions[i * 3 + 1] = this.water.getWaveHeight(b.pos.x, b.pos.z) + 0.4 + Math.random() * 0.6;
            positions[i * 3 + 2] = b.pos.z - Math.cos(b.heading) * stern - Math.sin(b.heading) * spread;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mesh = new THREE.Points(geo, new THREE.PointsMaterial({
            color: 0xe8fbff, size: 1.6, transparent: true, opacity: 0.8, depthWrite: false,
        }));
        this.scene.add(mesh);
        this.wakeParticles.push({ mesh, life: 1.2 });
    }

    /** Boat positions for the radar and the world map. */
    public forEachBoat(fn: (x: number, z: number, kind: BoatKind, isPlayer: boolean) => void) {
        for (let i = 0; i < this.boats.length; i++) {
            fn(this.boats[i].pos.x, this.boats[i].pos.z, this.boats[i].kind, i === this.playerBoat);
        }
    }
}
