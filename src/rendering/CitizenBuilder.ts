import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Realistic low-poly humans with baked vertex colours: skin, hair, face, clothes.
// Rendered through InstancedMesh whose material has `vertexColors: true`, so a single
// draw call still yields multi-colour, human-looking citizens (not flat blocks).
export class CitizenBuilder {
    private static readonly SKIN_TONES = [0xe6b58e, 0xd29b73, 0xa9744f, 0x8a5a3b, 0xf1c7a6];
    private static readonly HAIR_TONES = [0x2a1c10, 0x4a3525, 0x6b4a2a, 0x111111, 0x55504a];

    // Paint every vertex of a geometry one colour, returning a non-indexed geo with a `color` attr.
    private static paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
        const g = geo.index ? geo.toNonIndexed() : geo;
        const c = new THREE.Color(hex);
        const count = g.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) { colors[i*3] = c.r; colors[i*3+1] = c.g; colors[i*3+2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return g;
    }

    private static box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry {
        const b = new THREE.BoxGeometry(w, h, d);
        b.translate(x, y, z);
        return this.paint(b, hex);
    }

    // Shared head with a real face: skin skull, hair cap, two eyes, nose.
    private static buildHead(cy: number, size: number, hair: number, skin: number): THREE.BufferGeometry[] {
        const parts: THREE.BufferGeometry[] = [];
        const hs = size;
        parts.push(this.box(hs, hs, hs, 0, cy, 0, skin));                                   // skull
        parts.push(this.box(hs * 1.05, hs * 0.45, hs * 1.05, 0, cy + hs * 0.42, 0, hair));  // hair cap
        parts.push(this.box(hs * 0.5, hs * 0.4, 0.02, 0, cy + hs * 0.2, hs * 0.5, hair));    // fringe
        // Eyes (white sclera + dark pupil)
        const eyeY = cy + hs * 0.05, eyeZ = hs * 0.5 + 0.01, ex = hs * 0.2;
        parts.push(this.box(hs * 0.22, hs * 0.18, 0.03, ex, eyeY, eyeZ, 0xffffff));
        parts.push(this.box(hs * 0.22, hs * 0.18, 0.03, -ex, eyeY, eyeZ, 0xffffff));
        parts.push(this.box(hs * 0.09, hs * 0.12, 0.05, ex, eyeY, eyeZ + 0.01, 0x161616));
        parts.push(this.box(hs * 0.09, hs * 0.12, 0.05, -ex, eyeY, eyeZ + 0.01, 0x161616));
        // Nose
        parts.push(this.box(hs * 0.14, hs * 0.18, hs * 0.16, 0, cy - hs * 0.12, hs * 0.5, skin));
        return parts;
    }

    // Outfit palettes for variety: [skinIdx, hairIdx, shirt, pants, shoe]
    private static readonly MALE_OUTFITS: [number, number, number, number, number][] = [
        [0, 0, 0x2d6cb0, 0x2a2a32, 0x141418], // blue shirt
        [2, 3, 0x9c3b3b, 0x33323a, 0x20140f], // red shirt, dark skin
        [1, 1, 0x2f7d4f, 0x40342a, 0x18120c], // green jacket
        [3, 0, 0xcfa23a, 0x2b2b30, 0x141414], // tan, black hair
        [4, 4, 0x6a4f8c, 0x222228, 0x101014], // purple hoodie
    ];
    private static readonly FEMALE_OUTFITS: [number, number, number, number, number][] = [
        [4, 2, 0xc0497a, 0x3a2f55, 0x201018], // pink top
        [1, 0, 0x2a8a8a, 0x2b2b40, 0x161018], // teal
        [3, 1, 0xd98c2b, 0x4a2a3a, 0x1a1014], // orange
        [0, 3, 0x8c3b6a, 0x222238, 0x14101a], // magenta, black hair
        [2, 2, 0x5a7d3a, 0x33402a, 0x12140c], // olive
    ];

    static createMaleCitizen(variant = 0): THREE.BufferGeometry {
        const o = this.MALE_OUTFITS[variant % this.MALE_OUTFITS.length];
        const skin = this.SKIN_TONES[o[0]];
        const hair = this.HAIR_TONES[o[1]];
        const shirt = o[2], pants = o[3], shoe = o[4];
        const g: THREE.BufferGeometry[] = [];
        // Torso (shirt) + hips
        g.push(this.box(0.58, 0.55, 0.30, 0, 1.18, 0, shirt));
        g.push(this.box(0.5, 0.22, 0.27, 0, 0.82, 0, pants));
        // Neck
        g.push(this.box(0.16, 0.12, 0.16, 0, 1.5, 0, skin));
        // Head + face
        this.buildHead(1.7, 0.3, hair, skin).forEach(p => g.push(p));
        // Arms (sleeve + skin hand)
        [0.42, -0.42].forEach(x => {
            g.push(this.box(0.17, 0.5, 0.17, x, 1.2, 0, shirt));
            g.push(this.box(0.16, 0.18, 0.16, x, 0.9, 0, skin));
        });
        // Legs (pants) + shoes
        [0.15, -0.15].forEach(x => {
            g.push(this.box(0.2, 0.7, 0.2, x, 0.45, 0, pants));
            g.push(this.box(0.22, 0.12, 0.3, x, 0.06, 0.04, shoe));
        });
        return mergeGeometries(g) || new THREE.BoxGeometry(1, 1, 1);
    }

    static createFemaleCitizen(variant = 0): THREE.BufferGeometry {
        const o = this.FEMALE_OUTFITS[variant % this.FEMALE_OUTFITS.length];
        const skin = this.SKIN_TONES[o[0]];
        const hair = this.HAIR_TONES[o[1]];
        const top = o[2], skirt = o[3], shoe = o[4];
        const g: THREE.BufferGeometry[] = [];
        // Slimmer torso
        g.push(this.box(0.46, 0.5, 0.26, 0, 1.15, 0, top));
        g.push(this.box(0.44, 0.3, 0.27, 0, 0.78, 0, skirt)); // skirt
        g.push(this.box(0.14, 0.1, 0.14, 0, 1.44, 0, skin));  // neck
        // Head + face + long hair
        this.buildHead(1.62, 0.28, hair, skin).forEach(p => g.push(p));
        g.push(this.box(0.34, 0.35, 0.12, 0, 1.5, -0.16, hair)); // long hair back
        // Arms
        [0.34, -0.34].forEach(x => {
            g.push(this.box(0.14, 0.48, 0.14, x, 1.12, 0, top));
            g.push(this.box(0.13, 0.16, 0.13, x, 0.84, 0, skin));
        });
        // Legs + heels
        [0.12, -0.12].forEach(x => {
            g.push(this.box(0.16, 0.68, 0.16, x, 0.42, 0, skin));
            g.push(this.box(0.17, 0.1, 0.26, x, 0.05, 0.03, shoe));
        });
        return mergeGeometries(g) || new THREE.BoxGeometry(1, 1, 1);
    }

    static createCitizen(): THREE.BufferGeometry {
        return this.createMaleCitizen();
    }
}
