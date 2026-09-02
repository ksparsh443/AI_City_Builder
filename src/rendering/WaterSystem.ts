import * as THREE from 'three';
import { WORLD, cheb, isWater } from '../world/WorldConfig';

/**
 * The sea around the island.
 *
 * Two surfaces are used so waves stay cheap: a high-resolution patch that
 * follows the player and actually undulates, and a flat plane that fills the
 * horizon out to the sky. Both share a colour so the seam is invisible.
 *
 * `getWaveHeight` reproduces the vertex displacement on the CPU, which is what
 * boats, swimming and the wake particles ride on.
 */
export class WaterSystem {
    public group = new THREE.Group();

    private nearWater!: THREE.Mesh;
    private farWater!: THREE.Mesh;
    private foam!: THREE.LineSegments;
    private baseY = WORLD.SEA_LEVEL;
    private time = 0;
    private frame = 0;
    /**
     * Swell multiplier, driven by the weather's wind strength. Boats, swimming
     * and the surface mesh all read the same wave function, so raising this
     * lifts the entire sea consistently.
     */
    public windScale = 1;

    /** Vertex positions of the near patch in their flat rest state. */
    private restXZ!: Float32Array;

    // Wave train — kept as constants so the GPU mesh and the CPU query agree.
    private static readonly W = [
        { amp: 0.85, freq: 0.0180, speed: 1.15, dirX: 1.00, dirZ: 0.20 },
        { amp: 0.55, freq: 0.0320, speed: 1.70, dirX: -0.35, dirZ: 0.94 },
        { amp: 0.30, freq: 0.0640, speed: 2.60, dirX: 0.70, dirZ: -0.72 },
    ];

    constructor(scene: THREE.Scene) {
        this.buildSurfaces();
        this.buildFoamLine();
        scene.add(this.group);
    }

    private buildSurfaces() {
        // Sunset-lagoon palette: deep teal body with a bright specular sheen.
        const waterMat = new THREE.MeshStandardMaterial({
            color: 0x0d5f74,
            emissive: 0x0a3d55,
            emissiveIntensity: 0.35,
            metalness: 0.92,
            roughness: 0.08,
            transparent: true,
            opacity: 0.88,
            side: THREE.DoubleSide,
        });

        // 96 segments across 5200 units gives ~6 samples per wave crest, which
        // is enough for the swell to read without making the per-frame vertex
        // walk expensive.
        const NEAR_SIZE = 5200, NEAR_SEGS = 96;
        const nearGeo = new THREE.PlaneGeometry(NEAR_SIZE, NEAR_SIZE, NEAR_SEGS, NEAR_SEGS);
        nearGeo.rotateX(-Math.PI / 2);
        const pos = nearGeo.attributes.position as THREE.BufferAttribute;
        this.restXZ = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
            this.restXZ[i * 2] = pos.getX(i);
            this.restXZ[i * 2 + 1] = pos.getZ(i);
        }
        this.nearWater = new THREE.Mesh(nearGeo, waterMat);
        this.nearWater.position.y = this.baseY;
        this.nearWater.renderOrder = 1;

        // Horizon filler — flat, and a touch lower so it never z-fights the patch.
        const farGeo = new THREE.PlaneGeometry(90000, 90000);
        farGeo.rotateX(-Math.PI / 2);
        this.farWater = new THREE.Mesh(farGeo, waterMat.clone());
        (this.farWater.material as THREE.MeshStandardMaterial).opacity = 0.95;
        this.farWater.position.y = this.baseY - 0.35;
        this.farWater.layers.enable(1);

        this.group.add(this.farWater, this.nearWater);
    }

    /** Glowing surf line traced along the island's waterline. */
    private buildFoamLine() {
        const pts: number[] = [];
        const c = WORLD.SHORE + 6;
        const STEPS = 320;
        const cornerAt = (u: number): [number, number] => {
            const s = (u % 1) * 4, side = Math.floor(s), f = s - side;
            switch (side) {
                case 0:  return [-c + 2 * c * f, -c];
                case 1:  return [c, -c + 2 * c * f];
                case 2:  return [c - 2 * c * f, c];
                default: return [-c, c - 2 * c * f];
            }
        };
        for (let i = 0; i < STEPS; i++) {
            const [x1, z1] = cornerAt(i / STEPS);
            const [x2, z2] = cornerAt((i + 1) / STEPS);
            pts.push(x1, this.baseY + 0.4, z1, x2, this.baseY + 0.4, z2);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
        this.foam = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
            color: 0xbdf6ff, transparent: true, opacity: 0.65,
        }));
        this.group.add(this.foam);
    }

    /**
     * Surface height at a world position — the same sum of sines the mesh uses.
     * Waves flatten out in the shallows so the surf does not clip through sand.
     */
    public getWaveHeight(x: number, z: number): number {
        let h = 0;
        for (const w of WaterSystem.W) {
            h += Math.sin((x * w.dirX + z * w.dirZ) * w.freq + this.time * w.speed) * w.amp;
        }
        const shallow = THREE.MathUtils.clamp((cheb(x, z) - WORLD.SHORE) / 260, 0, 1);
        return this.baseY + h * shallow * this.windScale;
    }

    /** True when a point is beneath the moving surface, over navigable water. */
    public isSubmerged(x: number, y: number, z: number): boolean {
        return isWater(x, z) && y < this.getWaveHeight(x, z);
    }

    public get seaLevel(): number { return this.baseY; }

    public update(dt: number, focus: THREE.Vector3) {
        this.time += dt;

        // Keep the detailed patch under the player, snapped so vertices do not
        // shimmer as it slides.
        const SNAP = 100;
        this.nearWater.position.x = Math.round(focus.x / SNAP) * SNAP;
        this.nearWater.position.z = Math.round(focus.z / SNAP) * SNAP;
        this.farWater.position.x = this.nearWater.position.x;
        this.farWater.position.z = this.nearWater.position.z;

        const pos = this.nearWater.geometry.attributes.position as THREE.BufferAttribute;
        const ox = this.nearWater.position.x, oz = this.nearWater.position.z;
        for (let i = 0; i < pos.count; i++) {
            const lx = this.restXZ[i * 2], lz = this.restXZ[i * 2 + 1];
            pos.setY(i, this.getWaveHeight(lx + ox, lz + oz) - this.baseY);
        }
        pos.needsUpdate = true;
        // Normals cost more than the height walk itself, and the swell moves
        // slowly enough that refreshing them on alternate frames is invisible.
        this.frame++;
        if (this.frame % 2 === 0) this.nearWater.geometry.computeVertexNormals();

        // Surf breathes in and out
        const foamMat = this.foam.material as THREE.LineBasicMaterial;
        foamMat.opacity = 0.4 + Math.sin(this.time * 1.6) * 0.25;
    }
}
