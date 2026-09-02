import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cheb, terrainHeight, terrainColor, fbm } from '../world/WorldConfig';

export interface RingSpec {
    /** Inner Chebyshev radius of the ring. */
    inner: number;
    /** Outer Chebyshev radius of the ring. */
    outer: number;
    /** Quads around the perimeter. */
    around: number;
    /** Quads from inner to outer edge. */
    across: number;
}

/** Raw triangle soup, ready to hand to a Rapier trimesh collider. */
export interface TriMeshData { vertices: Float32Array; indices: Uint32Array; }

/**
 * Beaches, sea floor and mountains.
 *
 * The world outside the city is built from *square rings* — a grid parameterised
 * by (distance from centre, position around the perimeter). That matches the
 * square island layout in WorldConfig exactly, keeps the beach at high detail
 * without wasting vertices on the empty city interior, and gives a mesh whose
 * vertices can be resampled cheaply for physics colliders.
 */
export class TerrainBuilder {

    /** Point on the perimeter of a square of half-size `c`, at 0..1 around. */
    private static squarePoint(c: number, u: number): [number, number] {
        const s = (u % 1) * 4;
        const side = Math.floor(s);
        const f = s - side;
        switch (side) {
            case 0:  return [-c + 2 * c * f, -c];
            case 1:  return [c, -c + 2 * c * f];
            case 2:  return [c - 2 * c * f, c];
            default: return [-c, c - 2 * c * f];
        }
    }

    /** Vertex-coloured ring mesh sampled from the world height field. */
    static createTerrainRing(spec: RingSpec): THREE.BufferGeometry {
        const { inner, outer, around, across } = spec;
        const cols = around + 1, rows = across + 1;
        const positions = new Float32Array(cols * rows * 3);
        const colors = new Float32Array(cols * rows * 3);

        for (let j = 0; j < rows; j++) {
            // Ease the sampling outward so the coastline gets the most detail.
            const tRaw = j / across;
            const t = tRaw * tRaw * 0.55 + tRaw * 0.45;
            const c = inner + (outer - inner) * t;
            for (let i = 0; i < cols; i++) {
                const [x, z] = this.squarePoint(c, i / around);
                const y = terrainHeight(x, z);
                const [r, g, b] = terrainColor(y, cheb(x, z));
                const k = (j * cols + i) * 3;
                positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
                colors[k] = r; colors[k + 1] = g; colors[k + 2] = b;
            }
        }

        const indices: number[] = [];
        for (let j = 0; j < across; j++) {
            for (let i = 0; i < around; i++) {
                const a = j * cols + i, b = a + 1;
                const c2 = (j + 1) * cols + i, d = c2 + 1;
                indices.push(a, c2, b, b, c2, d);
            }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        return geo;
    }

    /**
     * Coarse resample of the same ring for a physics trimesh.
     * Deliberately far lower resolution than the visual mesh — the player only
     * needs to stand on it, not look at it.
     */
    static createColliderData(spec: RingSpec): TriMeshData {
        const { inner, outer, around, across } = spec;
        const cols = around + 1, rows = across + 1;
        const vertices = new Float32Array(cols * rows * 3);

        for (let j = 0; j < rows; j++) {
            const t = j / across;
            const c = inner + (outer - inner) * t;
            for (let i = 0; i < cols; i++) {
                const [x, z] = this.squarePoint(c, i / around);
                const k = (j * cols + i) * 3;
                vertices[k] = x;
                vertices[k + 1] = terrainHeight(x, z);
                vertices[k + 2] = z;
            }
        }

        const idx: number[] = [];
        for (let j = 0; j < across; j++) {
            for (let i = 0; i < around; i++) {
                const a = j * cols + i, b = a + 1;
                const c2 = (j + 1) * cols + i, d = c2 + 1;
                idx.push(a, c2, b, b, c2, d);
            }
        }
        return { vertices, indices: new Uint32Array(idx) };
    }

    // ── Vegetation & beach props ─────────────────────────────────────────────

    private static paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
        const g = geo.index ? geo.toNonIndexed() : geo;
        const c = new THREE.Color(hex);
        const n = g.attributes.position.count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return g;
    }

    /** Curved palm — the single most Vice City object in the game. */
    static createPalmTree(): THREE.BufferGeometry {
        const parts: THREE.BufferGeometry[] = [];
        const TRUNK = 0x8a6a44, FROND = 0x2f8f4a, COCO = 0x5a4020;

        // Segmented, leaning trunk
        const SEGMENTS = 8, HEIGHT = 13;
        let lean = 0;
        for (let i = 0; i < SEGMENTS; i++) {
            const t = i / SEGMENTS;
            const r = 0.55 - t * 0.28;
            const seg = new THREE.CylinderGeometry(r * 0.92, r, HEIGHT / SEGMENTS, 6);
            lean += 0.28 * t;
            seg.translate(lean, HEIGHT * t + HEIGHT / (SEGMENTS * 2), 0);
            parts.push(this.paint(seg, TRUNK));
        }

        // Crown of drooping fronds
        const topY = HEIGHT, topX = lean;
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2;
            const frond = new THREE.BoxGeometry(5.2, 0.16, 0.95);
            frond.translate(2.6, 0, 0);          // pivot at the trunk
            frond.rotateZ(-0.55);                 // droop
            frond.rotateY(a);
            frond.translate(topX, topY + 0.4, 0);
            parts.push(this.paint(frond, i % 2 ? FROND : 0x3aa85c));
        }
        // Coconuts
        for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            const nut = new THREE.SphereGeometry(0.34, 6, 5);
            nut.translate(topX + Math.cos(a) * 0.6, topY - 0.3, Math.sin(a) * 0.6);
            parts.push(this.paint(nut, COCO));
        }
        return mergeGeometries(parts) || new THREE.BoxGeometry(1, 1, 1);
    }

    /** Weathered coastal boulder, used to break up the shoreline and foothills. */
    static createRock(seed = 0): THREE.BufferGeometry {
        const geo = new THREE.IcosahedronGeometry(3, 1);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const d = 0.6 + fbm(x * 0.4 + seed * 13, z * 0.4 + seed * 7, 3) * 0.9;
            pos.setXYZ(i, x * d, y * d * 0.72, z * d);
        }
        geo.computeVertexNormals();
        return this.paint(geo, 0x5d5560);
    }

    /** Striped beach umbrella. */
    static createUmbrella(): THREE.BufferGeometry {
        const parts: THREE.BufferGeometry[] = [];
        const pole = new THREE.CylinderGeometry(0.09, 0.09, 4.4, 6);
        pole.translate(0, 2.2, 0);
        parts.push(this.paint(pole, 0xd8d8d8));
        // Alternating canopy wedges give the classic candy-stripe look
        for (let i = 0; i < 8; i++) {
            const wedge = new THREE.CylinderGeometry(0.01, 2.6, 1.1, 4, 1, false, (i / 8) * Math.PI * 2, Math.PI / 4);
            wedge.translate(0, 4.5, 0);
            parts.push(this.paint(wedge, i % 2 ? 0xff4f8b : 0xfff2e0));
        }
        return mergeGeometries(parts) || new THREE.BoxGeometry(1, 1, 1);
    }

    /** Sun lounger. */
    static createLounger(): THREE.BufferGeometry {
        const parts: THREE.BufferGeometry[] = [];
        const bed = new THREE.BoxGeometry(1.5, 0.16, 3.4);
        bed.translate(0, 0.62, 0);
        parts.push(this.paint(bed, 0x25c7d8));
        const back = new THREE.BoxGeometry(1.5, 0.16, 1.3);
        back.rotateX(-0.75); back.translate(0, 1.05, -1.9);
        parts.push(this.paint(back, 0x25c7d8));
        [-0.6, 0.6].forEach(x => {
            [-1.4, 1.4].forEach(z => {
                const leg = new THREE.CylinderGeometry(0.07, 0.07, 0.6, 5);
                leg.translate(x, 0.3, z);
                parts.push(this.paint(leg, 0xe8e8e8));
            });
        });
        return mergeGeometries(parts) || new THREE.BoxGeometry(1, 1, 1);
    }

    /**
     * Wooden pier running out over the water along -Z, decked at `deckY`.
     * Pilings are sunk well below the surface so the pier reads as built into
     * the sea floor rather than floating on it.
     */
    static createPier(length: number, deckY: number): THREE.BufferGeometry {
        const parts: THREE.BufferGeometry[] = [];
        const DECK = 0x9b7b52, POST = 0x6a5238, RAIL = 0xf3e7d3;

        const deck = new THREE.BoxGeometry(11, 0.7, length);
        deck.translate(0, deckY, -length / 2);
        parts.push(this.paint(deck, DECK));

        const POSTS = Math.max(2, Math.floor(length / 14));
        for (let i = 0; i < POSTS; i++) {
            const z = -(i + 0.5) * (length / POSTS);
            [-4.6, 4.6].forEach(x => {
                const post = new THREE.CylinderGeometry(0.45, 0.45, 46, 6);
                post.translate(x, deckY - 23, z);
                parts.push(this.paint(post, POST));
            });
        }

        // Handrails
        [-5.3, 5.3].forEach(x => {
            const rail = new THREE.BoxGeometry(0.22, 0.22, length);
            rail.translate(x, deckY + 1.5, -length / 2);
            parts.push(this.paint(rail, RAIL));
            for (let i = 0; i < POSTS * 2; i++) {
                const z = -(i + 0.5) * (length / (POSTS * 2));
                const stud = new THREE.BoxGeometry(0.18, 1.6, 0.18);
                stud.translate(x, deckY + 0.8, z);
                parts.push(this.paint(stud, RAIL));
            }
        });

        return mergeGeometries(parts) || new THREE.BoxGeometry(1, 1, 1);
    }

    /** Pastel art-deco beachfront hotel — the Ocean Drive silhouette. */
    static createDecoHotel(seed: number): THREE.BufferGeometry {
        const parts: THREE.BufferGeometry[] = [];
        const PASTELS = [0xffd6e8, 0xcdf3ff, 0xfff0c2, 0xd8ffe0, 0xffd9c2];
        const body = PASTELS[seed % PASTELS.length];
        const floors = 3 + (seed % 3);
        const w = 26 + (seed % 4) * 4, d = 20;

        // Stepped deco massing: each floor slightly inset
        for (let f = 0; f < floors; f++) {
            const inset = f * 1.6;
            const slab = new THREE.BoxGeometry(w - inset * 2, 5.4, d - inset);
            slab.translate(0, 2.7 + f * 5.6, -inset / 2);
            parts.push(this.paint(slab, body));
            // White banding between floors — the deco "eyebrow"
            const band = new THREE.BoxGeometry(w - inset * 2 + 0.8, 0.5, d - inset + 0.8);
            band.translate(0, 5.5 + f * 5.6, -inset / 2);
            parts.push(this.paint(band, 0xffffff));
        }
        // Central tower fin
        const fin = new THREE.BoxGeometry(4.5, 7, 4.5);
        fin.translate(0, floors * 5.6 + 3.5, 0);
        parts.push(this.paint(fin, 0xffffff));
        // Ground-floor glass
        const glass = new THREE.BoxGeometry(w - 4, 3.4, 0.4);
        glass.translate(0, 2.2, d / 2 + 0.1);
        parts.push(this.paint(glass, 0x2b3a52));

        return mergeGeometries(parts) || new THREE.BoxGeometry(1, 1, 1);
    }
}
