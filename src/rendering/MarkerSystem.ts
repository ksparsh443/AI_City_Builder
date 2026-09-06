import * as THREE from 'three';

/**
 * GTA-style ground markers.
 *
 * A marker is a translucent yellow column standing on a pulsing ring. Walk into
 * the column and the marker reports itself as "active", which is what drives the
 * on-screen ENTER prompt and the H key. Markers are the only places the world
 * lets you go inside, so "is there a door here?" has exactly one answer instead
 * of the old "nearest of 400 towers within 80 metres" guess.
 */

export type MarkerAction = 'enter' | 'garage';

export interface Marker {
    pos: THREE.Vector3;
    /** Free-form payload the caller uses to decide what entering means. */
    payload: any;
    action: MarkerAction;
    label: string;
    /** Ground radius the player must stand inside. */
    radius: number;
    /**
     * How far away this marker is still drawn. Landmarks and shops keep the
     * full range; the thousands of ordinary city doors use a short one, or a
     * dense block would render as a wall of yellow columns.
     */
    drawRange: number;
}

const COLUMN_HEIGHT = 9;
const RING_SEGMENTS = 28;

export class MarkerSystem {
    private group = new THREE.Group();
    private columns!: THREE.InstancedMesh;
    private rings!: THREE.InstancedMesh;
    private dummy = new THREE.Object3D();
    private time = 0;

    public markers: Marker[] = [];
    /** Marker the player is currently standing in, or null. */
    public active: Marker | null = null;

    /** Scratch list reused every frame so the draw pass allocates nothing. */
    private visible: { m: Marker; dist: number }[] = [];

    /** Only markers this close to the player are drawn, so the draw stays cheap. */
    private static readonly DRAW_RANGE = 320;
    private static readonly CAPACITY = 64;

    constructor(private scene: THREE.Scene) {
        this.group.renderOrder = 900;
        this.scene.add(this.group);
        this.buildMeshes();
    }

    private buildMeshes() {
        // Open-ended cylinder: you see the far wall through the near one, which
        // is what gives the marker its glassy GTA look.
        const colGeo = new THREE.CylinderGeometry(3.2, 3.2, COLUMN_HEIGHT, 20, 1, true);
        colGeo.translate(0, COLUMN_HEIGHT / 2, 0);
        const colMat = new THREE.MeshBasicMaterial({
            color: 0xffd400,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
        });
        this.columns = new THREE.InstancedMesh(colGeo, colMat, MarkerSystem.CAPACITY);
        this.columns.frustumCulled = false;
        this.columns.count = 0;
        this.group.add(this.columns);

        const ringGeo = new THREE.RingGeometry(3.0, 4.2, RING_SEGMENTS);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0xffe066,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
        });
        this.rings = new THREE.InstancedMesh(ringGeo, ringMat, MarkerSystem.CAPACITY);
        this.rings.frustumCulled = false;
        this.rings.count = 0;
        this.group.add(this.rings);
    }

    public add(
        pos: THREE.Vector3,
        payload: any,
        label: string,
        action: MarkerAction = 'enter',
        radius = 5.5,
        drawRange = MarkerSystem.DRAW_RANGE,
    ) {
        this.markers.push({ pos: pos.clone(), payload, action, label, radius, drawRange });
    }

    /**
     * Animate the visible markers and resolve which one the player is inside.
     * Distance is compared on the horizontal plane only — a marker you are
     * standing on a roof above should not count as entered.
     */
    public update(dt: number, playerPos: THREE.Vector3 | null) {
        this.time += dt;
        if (!playerPos) { this.columns.count = 0; this.rings.count = 0; this.active = null; return; }

        const spin = this.time * 0.9;
        const bob = Math.sin(this.time * 2.2) * 0.35;
        const pulse = 0.85 + Math.sin(this.time * 3.0) * 0.15;

        let best: Marker | null = null;
        let bestDist = Infinity;

        // Collect what is in range first, then draw the *nearest* CAPACITY of
        // them. The old loop drew the first 64 it happened to walk past, so in
        // a dense district the columns around you could all be culled in favour
        // of ones on the far side of the block.
        this.visible.length = 0;
        for (const m of this.markers) {
            const dx = m.pos.x - playerPos.x;
            const dz = m.pos.z - playerPos.z;
            const dist = Math.hypot(dx, dz);

            if (dist < m.radius && dist < bestDist) { best = m; bestDist = dist; }
            if (dist <= m.drawRange) this.visible.push({ m, dist });
        }
        if (this.visible.length > MarkerSystem.CAPACITY) {
            this.visible.sort((a, b) => a.dist - b.dist);
            this.visible.length = MarkerSystem.CAPACITY;
        }

        let n = 0;
        for (const { m } of this.visible) {
            this.dummy.position.set(m.pos.x, m.pos.y + 0.4 + bob, m.pos.z);
            this.dummy.rotation.set(0, spin, 0);
            this.dummy.scale.set(1, 1, 1);
            this.dummy.updateMatrix();
            this.columns.setMatrixAt(n, this.dummy.matrix);

            this.dummy.position.set(m.pos.x, m.pos.y + 0.25, m.pos.z);
            this.dummy.rotation.set(0, -spin * 0.6, 0);
            this.dummy.scale.set(pulse, 1, pulse);
            this.dummy.updateMatrix();
            this.rings.setMatrixAt(n, this.dummy.matrix);

            n++;
        }

        this.columns.count = n;
        this.rings.count = n;
        this.columns.instanceMatrix.needsUpdate = true;
        this.rings.instanceMatrix.needsUpdate = true;
        this.active = best;
    }

    /** Nearest marker of any distance, for the "300m away" readout. */
    public nearest(playerPos: THREE.Vector3): { marker: Marker; dist: number } | null {
        let best: Marker | null = null;
        let bestDist = Infinity;
        for (const m of this.markers) {
            const d = Math.hypot(m.pos.x - playerPos.x, m.pos.z - playerPos.z);
            if (d < bestDist) { bestDist = d; best = m; }
        }
        return best ? { marker: best, dist: bestDist } : null;
    }

    public dispose() {
        this.scene.remove(this.group);
    }
}
