import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type BoatKind = 'speedboat' | 'jetski' | 'yacht' | 'trawler' | 'policeboat';

/** Handling profile per hull, consumed by BoatSystem and the player controller. */
export interface BoatSpec {
    kind: BoatKind;
    /** Top speed in world units per second. */
    topSpeed: number;
    /** How fast the hull swings to a new heading. */
    turnRate: number;
    /** Vertical offset from the water surface to the deck. */
    deckOffset: number;
    /** Uniform display scale. */
    scale: number;
    label: string;
}

export const BOAT_SPECS: Record<BoatKind, BoatSpec> = {
    speedboat:  { kind: 'speedboat',  topSpeed: 92, turnRate: 2.2, deckOffset: 1.5, scale: 2.4, label: 'Cyclone Speedboat' },
    jetski:     { kind: 'jetski',     topSpeed: 78, turnRate: 3.4, deckOffset: 1.1, scale: 2.0, label: 'Wave Runner' },
    yacht:      { kind: 'yacht',      topSpeed: 42, turnRate: 0.7, deckOffset: 3.2, scale: 4.5, label: 'Marina Yacht' },
    trawler:    { kind: 'trawler',    topSpeed: 30, turnRate: 0.9, deckOffset: 2.4, scale: 3.2, label: 'Bay Trawler' },
    policeboat: { kind: 'policeboat', topSpeed: 86, turnRate: 2.0, deckOffset: 1.7, scale: 2.6, label: 'Coastguard Interceptor' },
};

/**
 * Boat hulls, built as vertex-coloured merged geometry so an entire fleet
 * renders through one InstancedMesh per kind.
 *
 * Every hull points along +Z, sits with its waterline at y = 0, and is modelled
 * at roughly 1 unit = 1 metre before the per-spec display scale is applied.
 */
export class BoatBuilder {

    private static paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
        const g = geo.index ? geo.toNonIndexed() : geo;
        const c = new THREE.Color(hex);
        const n = g.attributes.position.count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return g;
    }

    private static box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
        const b = new THREE.BoxGeometry(w, h, d);
        b.translate(x, y, z);
        return this.paint(b, hex);
    }

    /**
     * Tapered planing hull: a stack of slices that narrow toward the bow, giving
     * a proper pointed prow instead of a brick.
     */
    private static hull(length: number, beam: number, depth: number, hex: number, keelHex: number): THREE.BufferGeometry[] {
        const parts: THREE.BufferGeometry[] = [];
        const SLICES = 7;
        for (let i = 0; i < SLICES; i++) {
            const t = i / (SLICES - 1);              // 0 = stern, 1 = bow
            const taper = 1 - Math.pow(t, 2.1) * 0.82;
            const z = -length / 2 + length * t;
            const sliceLen = length / SLICES + 0.05;
            parts.push(this.box(beam * taper, depth, sliceLen, 0, -depth / 2 + 0.25, z, hex));
            // Darker keel strake below the waterline
            parts.push(this.box(beam * taper * 0.6, depth * 0.55, sliceLen, 0, -depth * 0.95, z, keelHex));
        }
        // Rubbing strake along the sheer line — reads as a real gunwale
        [-1, 1].forEach(s => {
            parts.push(this.box(0.18, 0.34, length * 0.86, s * beam * 0.48, 0.32, -length * 0.04, 0xf2f2f2));
        });
        return parts;
    }

    static createSpeedboat(): THREE.BufferGeometry {
        const HULL = 0xf4f6f8, KEEL = 0xd8385a, TRIM = 0x1c2733;
        const p = this.hull(9.5, 3.0, 1.5, HULL, KEEL);
        // Raked windscreen + cockpit tub
        p.push(this.box(2.2, 0.9, 2.6, 0, 0.85, -0.4, TRIM));
        const screen = new THREE.BoxGeometry(2.2, 1.0, 0.15);
        screen.rotateX(-0.42); screen.translate(0, 1.5, 0.95);
        p.push(this.paint(screen, 0x88ccdd));
        // Vice racing stripe
        p.push(this.box(0.5, 0.12, 7.4, 0, 0.42, -0.4, KEEL));
        // Engine cowl + outboard
        p.push(this.box(2.0, 0.7, 1.8, 0, 0.6, -3.4, HULL));
        p.push(this.box(0.7, 1.3, 0.7, 0, -0.2, -4.7, TRIM));
        return mergeGeometries(p) || new THREE.BoxGeometry(1, 1, 1);
    }

    static createJetski(): THREE.BufferGeometry {
        const HULL = 0x18d0ff, SEAT = 0x14202c, TRIM = 0xffffff;
        const p = this.hull(5.0, 1.7, 1.0, HULL, 0x0e7fa8);
        p.push(this.box(1.0, 0.45, 2.1, 0, 0.5, -0.5, SEAT));         // saddle
        p.push(this.box(1.3, 0.8, 1.2, 0, 0.6, 1.2, HULL));           // nose cowl
        p.push(this.box(1.4, 0.1, 0.12, 0, 1.25, 1.0, TRIM));         // handlebars
        p.push(this.box(0.12, 0.55, 0.12, 0, 0.95, 1.05, SEAT));      // steering column
        return mergeGeometries(p) || new THREE.BoxGeometry(1, 1, 1);
    }

    static createYacht(): THREE.BufferGeometry {
        const HULL = 0xffffff, KEEL = 0x1b3f6b, TEAK = 0xb98c53, GLASS = 0x2c4f6b;
        const p = this.hull(22, 6.2, 2.6, HULL, KEEL);
        p.push(this.box(5.6, 0.16, 15, 0, 0.4, -1, TEAK));            // teak deck
        // Two-tier superstructure
        p.push(this.box(4.6, 2.6, 8.0, 0, 1.7, -2.5, HULL));
        p.push(this.box(4.7, 0.2, 8.1, 0, 3.05, -2.5, GLASS));
        p.push(this.box(3.4, 2.2, 5.0, 0, 4.2, -3.4, HULL));
        p.push(this.box(3.5, 1.1, 0.2, 0, 4.4, -0.95, GLASS));        // bridge glass
        // Radar mast and rails
        p.push(this.box(0.22, 3.2, 0.22, 0, 6.9, -4.0, 0xdadada));
        p.push(this.box(1.8, 0.14, 0.5, 0, 8.3, -4.0, 0xdadada));
        [-1, 1].forEach(s => p.push(this.box(0.1, 0.9, 9.5, s * 2.9, 1.0, 3.0, 0xdadada)));
        return mergeGeometries(p) || new THREE.BoxGeometry(1, 1, 1);
    }

    static createTrawler(): THREE.BufferGeometry {
        const HULL = 0x2f6f4f, KEEL = 0x1a3d2c, RUST = 0x8a5a3a, CABIN = 0xe8e2d0;
        const p = this.hull(15, 5.0, 2.4, HULL, KEEL);
        p.push(this.box(4.2, 0.16, 10, 0, 0.32, -1, RUST));
        p.push(this.box(3.6, 2.8, 4.0, 0, 1.8, -3.2, CABIN));         // wheelhouse
        p.push(this.box(3.7, 0.9, 0.2, 0, 2.4, -1.25, 0x33526b));     // window band
        p.push(this.box(0.9, 1.6, 0.9, 0.9, 3.9, -3.8, RUST));        // funnel
        // Boom mast and net gantry
        p.push(this.box(0.28, 6.5, 0.28, 0, 3.6, 1.2, RUST));
        const boom = new THREE.BoxGeometry(0.22, 0.22, 7.0);
        boom.rotateX(0.45); boom.translate(0, 5.0, -1.6);
        p.push(this.paint(boom, RUST));
        return mergeGeometries(p) || new THREE.BoxGeometry(1, 1, 1);
    }

    static createPoliceBoat(): THREE.BufferGeometry {
        const HULL = 0x1b3f8b, KEEL = 0x102455, TRIM = 0xffffff;
        const p = this.hull(11, 3.4, 1.7, HULL, KEEL);
        p.push(this.box(3.4, 0.16, 8.0, 0, 0.34, -0.6, TRIM));
        p.push(this.box(2.4, 1.9, 3.2, 0, 1.3, -1.6, TRIM));          // pilot house
        p.push(this.box(2.5, 0.7, 0.2, 0, 1.8, -0.05, 0x2a4a6b));
        p.push(this.box(0.5, 0.3, 0.5, -0.5, 2.4, -1.6, 0xff2222));   // light bar
        p.push(this.box(0.5, 0.3, 0.5, 0.5, 2.4, -1.6, 0x2266ff));
        p.push(this.box(0.6, 0.12, 8.6, 0, 0.55, -0.6, 0xffcc00));    // hazard stripe
        return mergeGeometries(p) || new THREE.BoxGeometry(1, 1, 1);
    }

    static create(kind: BoatKind): THREE.BufferGeometry {
        switch (kind) {
            case 'jetski':     return this.createJetski();
            case 'yacht':      return this.createYacht();
            case 'trawler':    return this.createTrawler();
            case 'policeboat': return this.createPoliceBoat();
            default:           return this.createSpeedboat();
        }
    }
}
