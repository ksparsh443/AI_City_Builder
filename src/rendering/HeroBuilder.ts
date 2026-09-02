import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type HeroArchetype = 'flier' | 'bruiser' | 'speedster' | 'sorcerer' | 'warlord' | 'shadow';

export interface HeroProfile {
    id: string;
    name: string;
    archetype: HeroArchetype;
    /** true for villains — they attack citizens and get hunted by the heroes. */
    villain: boolean;
    suit: number;
    accent: number;
    cape: number;
    /** Cruising altitude when airborne; 0 means this one stays on the ground. */
    flyHeight: number;
    speed: number;
    health: number;
    power: string;
}

/** The costumed population of Neural Metropolis. */
export const HERO_ROSTER: HeroProfile[] = [
    { id: 'gradient',  name: 'Gradient',     archetype: 'flier',     villain: false, suit: 0x1f6fff, accent: 0xffd329, cape: 0xff3b7f, flyHeight: 95,  speed: 46, health: 320, power: 'Flight · Kinetic Beam' },
    { id: 'tensor',    name: 'Tensor',       archetype: 'bruiser',   villain: false, suit: 0x2fbf6f, accent: 0xfff0a0, cape: 0x0d5c37, flyHeight: 0,   speed: 30, health: 520, power: 'Super Strength' },
    { id: 'flashpt',   name: 'Flashpoint',   archetype: 'speedster', villain: false, suit: 0xffcc22, accent: 0xff4422, cape: 0xff8800, flyHeight: 0,   speed: 88, health: 240, power: 'Hypervelocity' },
    { id: 'vectra',    name: 'Vectra',       archetype: 'sorcerer',  villain: false, suit: 0x8a4dff, accent: 0x00ffe1, cape: 0x2a0f52, flyHeight: 72,  speed: 40, health: 280, power: 'Arcane Shielding' },
    { id: 'neonwing',  name: 'Neon Wing',    archetype: 'flier',     villain: false, suit: 0xff4fd8, accent: 0x00e5ff, cape: 0x2b0a3d, flyHeight: 118, speed: 54, health: 300, power: 'Sonic Dive' },
    { id: 'bastion',   name: 'Bastion',      archetype: 'bruiser',   villain: false, suit: 0xc0c6d0, accent: 0x2f6fff, cape: 0x30363f, flyHeight: 0,   speed: 26, health: 640, power: 'Ground Pound' },
    { id: 'overfit',   name: 'Overfit',      archetype: 'warlord',   villain: true,  suit: 0x8b1230, accent: 0xff2b2b, cape: 0x2a0208, flyHeight: 80,  speed: 44, health: 460, power: 'Chaos Volley' },
    { id: 'nullptr',   name: 'Null Pointer', archetype: 'shadow',    villain: true,  suit: 0x14161c, accent: 0x9d00ff, cape: 0x05060a, flyHeight: 60,  speed: 52, health: 380, power: 'Phase Strike' },
    { id: 'entropy',   name: 'Entropy',      archetype: 'warlord',   villain: true,  suit: 0x3d2b52, accent: 0xff9500, cape: 0x120a1c, flyHeight: 0,   speed: 34, health: 500, power: 'Decay Field' },
    { id: 'blackbox',  name: 'Black Box',    archetype: 'shadow',    villain: true,  suit: 0x0a0a0c, accent: 0x00ff88, cape: 0x000000, flyHeight: 104, speed: 48, health: 420, power: 'Void Grasp' },
];

/**
 * Costumed characters — heroes and villains.
 *
 * Built as vertex-coloured merged geometry so the whole roster can be drawn
 * from a handful of InstancedMeshes. Proportions are deliberately heroic
 * (broad shoulders, tapered waist, long legs) so they read as distinct from
 * the ordinary citizens even at a distance.
 */
export class HeroBuilder {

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
     * Costumed figure, standing ~4 units tall with its feet at y = 0.
     * `flying` swaps the pose to the classic arms-forward, legs-trailing dive.
     */
    static createHero(p: HeroProfile, flying = false): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const SKIN = 0xe8b48c;
        const { suit, accent, cape } = p;
        const heavy = p.archetype === 'bruiser' || p.archetype === 'warlord';
        const shoulder = heavy ? 1.5 : 1.15;
        const waist = heavy ? 0.9 : 0.68;

        // ── Torso: broad chest tapering to a narrow waist ────────────────────
        g.push(this.box(shoulder, 0.62, 0.52, 0, 2.72, 0, suit));            // chest
        g.push(this.box(shoulder * 0.86, 0.42, 0.46, 0, 2.28, 0, suit));     // ribs
        g.push(this.box(waist, 0.4, 0.42, 0, 1.94, 0, suit));                // waist
        g.push(this.box(waist + 0.14, 0.28, 0.46, 0, 1.66, 0, accent));      // utility belt
        g.push(this.box(0.2, 0.2, 0.1, 0, 1.66, 0.24, 0xfff6c0));            // buckle

        // Chest emblem — a bright diamond, the silhouette read at distance
        const emblem = new THREE.BoxGeometry(0.42, 0.42, 0.06);
        emblem.rotateZ(Math.PI / 4);
        emblem.translate(0, 2.76, 0.28);
        g.push(this.paint(emblem, accent));

        // ── Head, mask and cowl ──────────────────────────────────────────────
        g.push(this.box(0.2, 0.2, 0.2, 0, 3.14, 0, SKIN));                   // neck
        g.push(this.box(0.6, 0.62, 0.6, 0, 3.55, 0, SKIN));                  // skull
        g.push(this.box(0.64, 0.3, 0.64, 0, 3.86, 0, suit));                 // cowl crown
        g.push(this.box(0.66, 0.2, 0.14, 0, 3.62, 0.3, suit));               // domino mask
        // Glowing eye slits
        [0.15, -0.15].forEach(x => g.push(this.box(0.16, 0.07, 0.05, x, 3.62, 0.37, accent)));
        // Jawline so the face is not a blank block
        g.push(this.box(0.42, 0.12, 0.1, 0, 3.36, 0.31, SKIN));

        if (p.archetype === 'sorcerer') {
            const crest = new THREE.BoxGeometry(0.5, 0.5, 0.06);
            crest.rotateZ(Math.PI / 4); crest.translate(0, 4.35, 0);
            g.push(this.paint(crest, accent));
        }
        if (p.archetype === 'warlord') {
            [0.34, -0.34].forEach(x => {
                const horn = new THREE.ConeGeometry(0.12, 0.6, 5);
                horn.rotateZ(x > 0 ? -0.5 : 0.5);
                horn.translate(x, 4.15, 0);
                g.push(this.paint(horn, accent));
            });
        }

        // ── Arms ─────────────────────────────────────────────────────────────
        const armY = flying ? 2.9 : 2.5;
        const armZ = flying ? 0.9 : 0;
        [1, -1].forEach(s => {
            const ax = s * (shoulder / 2 + 0.16);
            g.push(this.box(0.34, 0.3, 0.34, ax, 2.86, 0, accent));                  // pauldron
            const upper = new THREE.BoxGeometry(0.26, 0.62, 0.26);
            if (flying) upper.rotateX(-1.25);
            upper.translate(ax, armY, armZ * 0.45);
            g.push(this.paint(upper, suit));
            const fore = new THREE.BoxGeometry(0.24, 0.58, 0.24);
            if (flying) fore.rotateX(-1.45);
            fore.translate(ax, flying ? armY + 0.12 : armY - 0.6, flying ? armZ + 0.5 : 0);
            g.push(this.paint(fore, suit));
            // Gauntlet + fist
            g.push(this.box(0.3, 0.2, 0.3, ax, flying ? armY + 0.4 : armY - 0.92, flying ? armZ + 0.95 : 0, accent));
            g.push(this.box(0.26, 0.24, 0.26, ax, flying ? armY + 0.55 : armY - 1.12, flying ? armZ + 1.15 : 0, SKIN));
        });

        // ── Legs ─────────────────────────────────────────────────────────────
        [0.28, -0.28].forEach(x => {
            const thighRot = flying ? 0.55 : 0;
            const thigh = new THREE.BoxGeometry(0.34, 0.82, 0.34);
            if (flying) thigh.rotateX(thighRot);
            thigh.translate(x, 1.22, flying ? -0.22 : 0);
            g.push(this.paint(thigh, suit));
            const shin = new THREE.BoxGeometry(0.3, 0.78, 0.3);
            if (flying) shin.rotateX(thighRot * 1.5);
            shin.translate(x, 0.5, flying ? -0.65 : 0);
            g.push(this.paint(shin, suit));
            // High boots
            g.push(this.box(0.36, 0.42, 0.44, x, flying ? 0.22 : 0.2, flying ? -0.95 : 0.05, accent));
        });

        // ── Cape ─────────────────────────────────────────────────────────────
        if (p.archetype !== 'speedster') {
            // Two tapering panels give the cape a wind-caught silhouette
            const upperCape = new THREE.BoxGeometry(shoulder + 0.3, 1.3, 0.1);
            if (flying) upperCape.rotateX(-0.5);
            upperCape.translate(0, 2.45, flying ? -0.75 : -0.36);
            g.push(this.paint(upperCape, cape));
            const lowerCape = new THREE.BoxGeometry(shoulder + 0.55, 1.5, 0.09);
            if (flying) lowerCape.rotateX(-0.95);
            lowerCape.translate(0, flying ? 2.15 : 1.35, flying ? -2.0 : -0.46);
            g.push(this.paint(lowerCape, cape));
        } else {
            // Speedsters get trailing energy vanes instead of a cape
            [1, -1].forEach(s => {
                const vane = new THREE.BoxGeometry(0.12, 0.5, 1.4);
                vane.translate(s * 0.42, 3.55, -0.7);
                g.push(this.paint(vane, accent));
            });
        }

        return mergeGeometries(g) || new THREE.BoxGeometry(1, 1, 1);
    }

    /** Glowing aura shell drawn around an active hero. */
    static createAura(): THREE.BufferGeometry {
        const geo = new THREE.SphereGeometry(2.4, 12, 10);
        geo.scale(1, 1.5, 1);
        geo.translate(0, 2.2, 0);
        return geo;
    }
}
