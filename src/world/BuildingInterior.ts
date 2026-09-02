import * as THREE from 'three';

/**
 * An axis-aligned collider, optionally pitched about X so ramps can slope.
 * Deliberately plain data: the renderer turns these into Rapier bodies without
 * this module needing to know anything about the physics engine.
 */
export interface ColliderBox {
    pos: [number, number, number];
    half: [number, number, number];
    /** Pitch about the X axis, radians. Used only by the stair ramps. */
    rotX?: number;
}

export type InteriorKind =
    | 'office' | 'apartment' | 'home'
    | 'pizza' | 'diner' | 'market' | 'club' | 'gunstore';

export interface InteriorResult {
    group: THREE.Group;
    colliders: ColliderBox[];
    /** Where the player appears on entering. */
    spawn: THREE.Vector3;
    /** Exit portal, for the "press H to leave" prompt. */
    exit: THREE.Vector3;
    floors: number;
    label: string;
    /** Y of each walkable floor, for the floor readout. */
    floorHeights: number[];
}

// ── Dimensions ───────────────────────────────────────────────────────────────
// One place to change the whole building's proportions.
const PLATE_X = 45;        // main floor plate half-width
const PLATE_Z = 35;        // main floor plate half-depth
const FLOOR_H = 14;        // floor-to-floor height
const SLAB = 0.5;          // slab half-thickness
const SHAFT_X0 = -70;      // stairwell shaft, outer edge
// Inner edge is flush with the plate: any gap here and the player capsule can
// slip between the shaft floor and the floor slab.
const SHAFT_X1 = -PLATE_X;
const SHAFT_Z = 30;        // shaft half-depth
const WALL = 0.6;          // wall half-thickness

// 'home' is single-storey like a shop: one room you walk into off the street,
// not a tower with a stairwell.
const SHOP_KINDS: InteriorKind[] = ['pizza', 'diner', 'market', 'club', 'gunstore', 'home'];

/** Palette per interior kind, so each reads as a different business. */
const THEMES: Record<InteriorKind, { floor: number; wall: number; accent: number; light: number; label: string }> = {
    office:    { floor: 0x3a3f47, wall: 0x6d7480, accent: 0x00d0ff, light: 0xdfefff, label: 'OFFICE TOWER' },
    apartment: { floor: 0x6b4a2f, wall: 0xbfae95, accent: 0xffb066, light: 0xfff0d8, label: 'APARTMENTS' },
    pizza:     { floor: 0xc9c3b4, wall: 0xa8321f, accent: 0xffd24a, light: 0xfff0c0, label: "TONY'S PIZZA" },
    diner:     { floor: 0xd8d4c8, wall: 0x1f6f8a, accent: 0xff4f8b, light: 0xfff4e0, label: 'NEON DINER' },
    market:    { floor: 0xbfc4c8, wall: 0x2f7d4f, accent: 0xfff05a, light: 0xf4ffe8, label: '24/7 MARKET' },
    club:      { floor: 0x14101c, wall: 0x2a1440, accent: 0xff2bd0, light: 0x9b6bff, label: 'CLUB SATURATION' },
    gunstore:  { floor: 0x33302c, wall: 0x4a423a, accent: 0xff3b2b, light: 0xffd9a0, label: 'AMMU-NATION' },
    home:      { floor: 0x8a6a45, wall: 0xd9cbb2, accent: 0xffb066, light: 0xfff0d8, label: 'HOME' },
};

/** Shops are single-storey; towers get several floors. */
export function isShop(kind: InteriorKind): boolean {
    return SHOP_KINDS.includes(kind);
}

// ── Small helpers ────────────────────────────────────────────────────────────

function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.08, ...opts });
}

function glow(color: number, intensity = 1.4) {
    return new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: intensity, roughness: 0.4,
    });
}

function box(
    group: THREE.Group, material: THREE.Material,
    cx: number, cy: number, cz: number, hx: number, hy: number, hz: number,
): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), material);
    m.position.set(cx, cy, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
}

/**
 * Build a fully walkable interior.
 *
 * Layout is a main floor plate with a stair shaft bolted onto its west side.
 * Keeping the stairs *outside* the plate means every floor slab stays a simple
 * rectangle — no holes to cut, and one collider per floor instead of four.
 * Floors are joined by switchback ramps rather than steps, because the player
 * capsule has no step-up logic and would catch on stair treads.
 */
export function buildInterior(kind: InteriorKind, floorCount = 4): InteriorResult {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];
    const theme = THEMES[kind];
    const floors = isShop(kind) ? 1 : Math.max(1, floorCount);

    const floorMat = mat(theme.floor, { roughness: 0.55 });
    const wallMat = mat(theme.wall);
    const trimMat = mat(0xd8d8d8, { roughness: 0.4, metalness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({
        color: 0x9fd8ff, emissive: 0x9fd8ff, emissiveIntensity: 0.55,
        transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.4,
    });

    const topY = floors * FLOOR_H;
    const floorHeights: number[] = [];

    // ── Floor slabs ──────────────────────────────────────────────────────
    for (let f = 0; f < floors; f++) {
        const y = f * FLOOR_H;
        floorHeights.push(y);
        box(group, floorMat, 0, y - SLAB, 0, PLATE_X, SLAB, PLATE_Z);
        colliders.push({ pos: [0, y - SLAB, 0], half: [PLATE_X, SLAB, PLATE_Z] });

        // Ceiling light strips on every floor
        const ceilY = y + FLOOR_H - 1.2;
        for (let lx = -30; lx <= 30; lx += 20) {
            for (let lz = -22; lz <= 22; lz += 22) {
                box(group, glow(theme.light, 1.1), lx, ceilY, lz, 5, 0.16, 1.6);
            }
        }
    }
    // Roof slab
    box(group, floorMat, 0, topY - SLAB, 0, PLATE_X, SLAB, PLATE_Z);
    colliders.push({ pos: [0, topY - SLAB, 0], half: [PLATE_X, SLAB, PLATE_Z] });

    // ── Perimeter walls, spanning the full height ────────────────────────
    // One collider each rather than per-floor: the walls never change.
    const wallCY = topY / 2;
    [-1, 1].forEach(s => {
        box(group, wallMat, 0, wallCY, s * PLATE_Z, PLATE_X, wallCY, WALL);
        colliders.push({ pos: [0, wallCY, s * PLATE_Z], half: [PLATE_X, wallCY, WALL] });
    });
    // East wall solid; west wall is split to leave the stairwell doorway open.
    box(group, wallMat, PLATE_X, wallCY, 0, WALL, wallCY, PLATE_Z);
    colliders.push({ pos: [PLATE_X, wallCY, 0], half: [WALL, wallCY, PLATE_Z] });
    [-1, 1].forEach(s => {
        // Leaves a 16-unit gap at the middle of the west wall as the doorway.
        const segHalf = (PLATE_Z - 8) / 2;
        const cz = s * (8 + segHalf);
        box(group, wallMat, -PLATE_X, wallCY, cz, WALL, wallCY, segHalf);
        colliders.push({ pos: [-PLATE_X, wallCY, cz], half: [WALL, wallCY, segHalf] });
    });

    // Window bands on three sides, per floor — so it never feels like a sealed
    // box and there is something to look out of.
    for (let f = 0; f < floors; f++) {
        const y = f * FLOOR_H + FLOOR_H * 0.55;
        [-1, 1].forEach(s => box(group, glassMat, 0, y, s * (PLATE_Z - 0.9), PLATE_X - 4, 3.2, 0.2));
        box(group, glassMat, PLATE_X - 0.9, y, 0, 0.2, 3.2, PLATE_Z - 4);
        [-1, 1].forEach(s => box(group, trimMat, 0, y - 3.6, s * (PLATE_Z - 0.9), PLATE_X - 4, 0.35, 0.3));
    }

    buildStairShaft(group, colliders, floors, wallMat, trimMat, theme.accent);

    // ── Per-floor contents ───────────────────────────────────────────────
    if (isShop(kind)) {
        buildShop(group, kind, theme);
    } else {
        for (let f = 0; f < floors; f++) {
            const y = f * FLOOR_H;
            if (f === 0) buildLobby(group, y, theme);
            else if (kind === 'apartment') buildApartmentFloor(group, y, theme, f);
            else buildOfficeFloor(group, y, theme, f);
        }
    }

    // Exit portal on the south wall of the ground floor.
    const portal = box(group, glow(0x00ffaa, 1.8), 0, 4.5, PLATE_Z - 1.4, 4, 4.5, 0.25);
    (portal.material as THREE.MeshStandardMaterial).transparent = true;
    (portal.material as THREE.MeshStandardMaterial).opacity = 0.5;

    return {
        group,
        colliders,
        spawn: new THREE.Vector3(0, 2.5, PLATE_Z - 10),
        exit: new THREE.Vector3(0, 0, PLATE_Z - 4),
        floors,
        label: theme.label,
        floorHeights,
    };
}

/**
 * Switchback ramps in a shaft on the west side.
 *
 * Two parallel ramps per floor joined by a landing, each climbing half a
 * storey. Ramps rather than steps: a sloped collider is one body and the
 * capsule walks it smoothly, whereas discrete treads would need step-up logic
 * the player controller does not have.
 */
function buildStairShaft(
    group: THREE.Group, colliders: ColliderBox[], floors: number,
    wallMat: THREE.Material, trimMat: THREE.Material, accent: number,
) {
    const topY = floors * FLOOR_H;
    const cx = (SHAFT_X0 + SHAFT_X1) / 2;
    const halfX = (SHAFT_X1 - SHAFT_X0) / 2;
    const wallCY = topY / 2;

    // Shaft shell: outer wall plus both ends. The inner side stays open so it
    // connects to the plate doorway.
    box(group, wallMat, SHAFT_X0, wallCY, 0, WALL, wallCY, SHAFT_Z);
    colliders.push({ pos: [SHAFT_X0, wallCY, 0], half: [WALL, wallCY, SHAFT_Z] });
    [-1, 1].forEach(s => {
        box(group, wallMat, cx, wallCY, s * SHAFT_Z, halfX, wallCY, WALL);
        colliders.push({ pos: [cx, wallCY, s * SHAFT_Z], half: [halfX, wallCY, WALL] });
    });
    // Shaft floor at the bottom
    box(group, wallMat, cx, -SLAB, 0, halfX, SLAB, SHAFT_Z);
    colliders.push({ pos: [cx, -SLAB, 0], half: [halfX, SLAB, SHAFT_Z] });

    const RUN = 52;                      // z travel of one ramp
    const RISE = FLOOR_H / 2;            // half a storey per ramp
    const angle = Math.atan2(RISE, RUN);
    const rampLen = Math.hypot(RUN, RISE);
    const rampHalfW = 5;
    const rampA_x = SHAFT_X0 + 5;        // west ramp, travels -Z → +Z
    const rampB_x = SHAFT_X0 + 15;       // middle ramp, travels +Z → -Z
    const landHalf = 5;
    // Gallery strip along the inner edge, level with each floor. Without it the
    // player reaches the top of a flight and is stranded on the landing: the
    // ramps below are at half-storey heights, so there is no floor between the
    // arrival landing and the doorway into the plate.
    const walkHalfX = 2.5;
    const walkX = SHAFT_X1 - walkHalfX;

    const rampMat = mat(0x6a6f78, { roughness: 0.7 });
    const railMat = new THREE.MeshStandardMaterial({
        color: accent, emissive: accent, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.5,
    });

    // Gallery at every floor level, running the full depth of the shaft, so
    // each arrival landing connects to the plate doorway.
    for (let f = 0; f < floors; f++) {
        const y = f * FLOOR_H;
        box(group, wallMat, walkX, y - SLAB, 0, walkHalfX, SLAB, SHAFT_Z);
        colliders.push({ pos: [walkX, y - SLAB, 0], half: [walkHalfX, SLAB, SHAFT_Z] });
    }

    for (let f = 0; f < floors - 1; f++) {
        const base = f * FLOOR_H;

        // Ramp A rises from `base` at -Z to base+RISE at +Z.
        addRamp(group, colliders, rampMat, railMat,
            rampA_x, base + RISE / 2, 0, rampHalfW, rampLen / 2, -angle);
        box(group, rampMat, cx, base + RISE - SLAB, SHAFT_Z - landHalf, halfX, SLAB, landHalf);
        colliders.push({ pos: [cx, base + RISE - SLAB, SHAFT_Z - landHalf], half: [halfX, SLAB, landHalf] });

        // Ramp B rises from base+RISE at +Z to base+FLOOR_H at -Z.
        addRamp(group, colliders, rampMat, railMat,
            rampB_x, base + RISE + RISE / 2, 0, rampHalfW, rampLen / 2, angle);
        box(group, rampMat, cx, base + FLOOR_H - SLAB, -SHAFT_Z + landHalf, halfX, SLAB, landHalf);
        colliders.push({ pos: [cx, base + FLOOR_H - SLAB, -SHAFT_Z + landHalf], half: [halfX, SLAB, landHalf] });
    }

    // Floor markers on the shaft wall
    for (let f = 0; f < floors; f++) {
        box(group, trimMat, SHAFT_X0 + 0.9, f * FLOOR_H + 6, -SHAFT_Z + 8, 0.2, 1.4, 1.4);
    }
}

/** One sloped ramp plus its handrails. */
function addRamp(
    group: THREE.Group, colliders: ColliderBox[],
    rampMat: THREE.Material, railMat: THREE.Material,
    x: number, y: number, z: number, halfW: number, halfLen: number, rotX: number,
) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.5, halfLen * 2), rampMat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({ pos: [x, y, z], half: [halfW, 0.25, halfLen], rotX });

    [-1, 1].forEach(s => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, halfLen * 2), railMat);
        rail.position.set(x + s * halfW, y + 1.6, z);
        rail.rotation.x = rotX;
        group.add(rail);
    });
}

// ── Floor contents ───────────────────────────────────────────────────────────

function buildLobby(group: THREE.Group, y: number, theme: { accent: number; light: number }) {
    const deskMat = mat(0x2f3640, { roughness: 0.4, metalness: 0.3 });
    const seatMat = mat(0x394b59, { roughness: 0.8 });

    // Reception desk with a lit front panel
    box(group, deskMat, 0, y + 1.6, -18, 12, 1.6, 2);
    box(group, glow(theme.accent, 1.2), 0, y + 1.6, -15.9, 11, 0.9, 0.15);
    box(group, glow(theme.accent, 1.6), 0, y + 7, -33.5, 14, 1.4, 0.2);

    // Waiting area
    for (let i = -1; i <= 1; i++) {
        box(group, seatMat, i * 9, y + 1.0, 12, 3.5, 0.5, 1.8);
        box(group, seatMat, i * 9, y + 1.9, 13.4, 3.5, 1.4, 0.4);
    }
    // Planters
    [[-32, 20], [32, 20], [-32, -20], [32, -20]].forEach(([px, pz]) => {
        box(group, mat(0x4a4a4a), px, y + 1, pz, 1.8, 1, 1.8);
        box(group, mat(0x2f7d4f, { roughness: 0.9 }), px, y + 3.4, pz, 1.5, 1.6, 1.5);
    });
    // Elevator doors on the east wall — dressing; the stairs do the work
    [-8, 8].forEach(dz => {
        box(group, mat(0xb0b6c0, { metalness: 0.7, roughness: 0.25 }), 43.6, y + 4.5, dz, 0.3, 4.5, 3);
        box(group, glow(theme.accent, 1.0), 43.2, y + 9.6, dz, 0.2, 0.5, 1.2);
    });
}

function buildOfficeFloor(group: THREE.Group, y: number, theme: { accent: number }, floorIdx: number) {
    const deskMat = mat(0x8a7f6d, { roughness: 0.6 });
    const partMat = mat(0x5a6472, { roughness: 0.85 });
    const chairMat = mat(0x22262c, { roughness: 0.7 });
    const screenMat = glow(0x63d0ff, 1.5);

    // Desk pods in a grid, partitions between the rows
    for (let gx = -30; gx <= 30; gx += 20) {
        for (let gz = -22; gz <= 22; gz += 22) {
            for (const dx of [-4, 4]) {
                box(group, deskMat, gx + dx, y + 2.4, gz, 3.4, 0.2, 2);
                box(group, deskMat, gx + dx, y + 1.2, gz, 0.25, 1.2, 1.8);
                box(group, screenMat, gx + dx, y + 3.6, gz - 1.2, 1.6, 1.0, 0.1);
                box(group, chairMat, gx + dx, y + 1.2, gz + 2.6, 1.0, 0.2, 1.0);
                box(group, chairMat, gx + dx, y + 2.4, gz + 3.3, 1.0, 1.2, 0.2);
            }
            box(group, partMat, gx, y + 2.6, gz, 0.2, 2.6, 3.4);
        }
    }
    // Server racks along the north wall — this is an AI city, after all
    for (let i = -2; i <= 2; i++) {
        box(group, mat(0x1c2026, { metalness: 0.5, roughness: 0.4 }), i * 7, y + 4, -31, 2.4, 4, 1.6);
        for (let L = 0; L < 6; L++) {
            box(group, glow(theme.accent, 2.0),
                i * 7 - 1.6 + (L % 3) * 1.6, y + 1.6 + Math.floor(L / 3) * 3.2, -29.3, 0.5, 0.12, 0.1);
        }
    }
    box(group, glow(theme.accent, 1.4), 43.4, y + 10, 26, 0.2, 1.2, 1.2 + floorIdx * 0.6);
}

function buildApartmentFloor(group: THREE.Group, y: number, theme: { accent: number }, floorIdx: number) {
    const wallMat = mat(0xcabfa8, { roughness: 0.9 });
    const woodMat = mat(0x7a5535, { roughness: 0.7 });
    const sofaMat = mat(0x3f5f7a, { roughness: 0.85 });

    // Two apartments per floor, split by a corridor down the middle
    [-1, 1].forEach(side => {
        const zc = side * 18;
        box(group, wallMat, 0, y + 6, zc, PLATE_X - 2, 6, 0.4);
        box(group, woodMat, -28, y + 1.2, zc + side * 8, 4, 1.2, 6);
        box(group, mat(0xe8e2d8), -28, y + 2.6, zc + side * 8, 3.8, 0.4, 5.6);
        box(group, sofaMat, -6, y + 1.4, zc + side * 9, 5, 1.4, 2);
        box(group, woodMat, -6, y + 1.2, zc + side * 4, 3, 0.2, 1.6);
        box(group, mat(0x9aa2ab, { metalness: 0.4 }), 22, y + 1.8, zc + side * 10, 8, 1.8, 2);
        box(group, glow(0x7fd8ff, 1.2), 12, y + 4, zc + side * 3, 0.2, 2, 3.4);
    });
    box(group, glow(theme.accent, 1.2), 43.4, y + 10, 26, 0.2, 1.2, 1.2 + floorIdx * 0.6);
}

/** Themed single-storey shop fit-outs. */
function buildShop(group: THREE.Group, kind: InteriorKind, theme: { accent: number; floor: number; light: number }) {
    const y = 0;
    const woodMat = mat(0x7a5535, { roughness: 0.7 });
    const steelMat = mat(0xb8bec6, { metalness: 0.65, roughness: 0.3 });
    const tileMat = mat(0xd8d4c8, { roughness: 0.4 });

    // Every shop gets a big lit sign on the back wall
    box(group, glow(theme.accent, 2.2), 0, y + 9, -33.4, 16, 2, 0.25);

    if (kind === 'pizza') {
        // Chequerboard floor
        for (let i = -5; i <= 5; i++) {
            for (let j = -4; j <= 4; j++) {
                if ((i + j) % 2) continue;
                box(group, mat(0x8f1f14, { roughness: 0.5 }), i * 8, y + 0.05, j * 8, 4, 0.05, 4);
            }
        }
        // Service counter with a glass display
        box(group, woodMat, 0, y + 2, -20, 20, 2, 2.5);
        box(group, mat(0xbfe8ff, { transparent: true, opacity: 0.35, roughness: 0.1 }), 0, y + 4.4, -20, 20, 1.4, 2.2);
        // Stone oven with a glowing mouth
        box(group, mat(0x8a7f6d, { roughness: 0.95 }), -26, y + 4, -28, 7, 4, 5);
        box(group, glow(0xff6a1f, 2.6), -26, y + 3.4, -23.2, 3, 2, 0.3);
        box(group, steelMat, -26, y + 10, -28, 1.2, 2, 1.2);
        // Menu board above the counter
        box(group, mat(0x1c1c1c), 0, y + 8, -24, 9, 2.6, 0.2);
        for (let i = 0; i < 5; i++) {
            box(group, glow(0xffd24a, 1.2), -6 + i * 3, y + 8, -23.7, 1.1, 0.18, 0.1);
        }
        // Tables and chairs, with a pizza on each
        for (const [tx, tz] of [[-22, 10], [-8, 18], [8, 10], [22, 18], [0, 2], [24, 2]]) {
            box(group, woodMat, tx, y + 2.2, tz, 3, 0.25, 3);
            box(group, steelMat, tx, y + 1.1, tz, 0.35, 1.1, 0.35);
            for (const [ox, oz] of [[-4.2, 0], [4.2, 0], [0, -4.2], [0, 4.2]]) {
                box(group, mat(0xa8321f, { roughness: 0.8 }), tx + ox, y + 1.4, tz + oz, 1.2, 0.2, 1.2);
                box(group, mat(0xa8321f, { roughness: 0.8 }),
                    tx + ox + (ox ? Math.sign(ox) * 1.1 : 0), y + 2.6, tz + oz + (oz ? Math.sign(oz) * 1.1 : 0),
                    ox ? 0.2 : 1.2, 1.2, oz ? 0.2 : 1.2);
            }
            box(group, glow(0xe8b04a, 0.5), tx, y + 2.5, tz, 1.1, 0.12, 1.1);
        }
    } else if (kind === 'diner') {
        box(group, tileMat, 0, y + 0.06, 0, PLATE_X - 2, 0.06, PLATE_Z - 2);
        // Long bar with stools
        box(group, steelMat, 0, y + 2.2, -18, 26, 2.2, 2);
        box(group, glow(theme.accent, 1.4), 0, y + 4.5, -18, 26, 0.18, 2.1);
        for (let i = -5; i <= 5; i++) {
            box(group, steelMat, i * 4.5, y + 1.6, -13.5, 0.3, 1.6, 0.3);
            box(group, mat(0xff4f8b, { roughness: 0.7 }), i * 4.5, y + 3.4, -13.5, 1.2, 0.25, 1.2);
        }
        // Booths along the windows
        for (let i = -2; i <= 2; i++) {
            const bz = i * 12;
            box(group, mat(0x1f6f8a, { roughness: 0.8 }), 34, y + 2.4, bz, 4, 2.4, 4);
            box(group, tileMat, 27, y + 2.2, bz, 3, 0.2, 3.4);
        }
        box(group, glow(0xff2bd0, 1.6), -34, y + 3, 20, 2.5, 3, 1.5);   // jukebox
    } else if (kind === 'market') {
        box(group, tileMat, 0, y + 0.06, 0, PLATE_X - 2, 0.06, PLATE_Z - 2);
        // Shelving aisles stacked with colourful stock
        for (let a = -2; a <= 2; a++) {
            const ax = a * 16;
            for (let s = 0; s < 3; s++) box(group, steelMat, ax, y + 1.5 + s * 2.6, 0, 3, 0.16, 22);
            box(group, steelMat, ax, y + 4, -22, 3, 4, 0.2);
            for (let i = 0; i < 22; i++) {
                const hue = (i * 37) % 360;
                box(group, mat(new THREE.Color(`hsl(${hue},60%,55%)`).getHex()),
                    ax + (i % 2 ? 1.2 : -1.2), y + 2.3 + (i % 3) * 2.6, -20 + i * 1.9, 0.8, 0.7, 0.7);
            }
        }
        // Chiller cabinets glowing along the back
        for (let i = -1; i <= 1; i++) {
            box(group, mat(0x2f3a44, { metalness: 0.4 }), i * 14, y + 4, -31, 6, 4, 2);
            box(group, glow(0xbfe8ff, 1.4), i * 14, y + 4, -29.2, 5.6, 3.4, 0.15);
        }
        box(group, steelMat, 24, y + 1.6, 22, 5, 1.6, 2);              // checkout
    } else if (kind === 'club') {
        // Lit dancefloor grid
        for (let i = -4; i <= 4; i++) {
            for (let j = -3; j <= 3; j++) {
                const hue = ((i + j) * 40 + 280) % 360;
                box(group, glow(new THREE.Color(`hsl(${hue},90%,55%)`).getHex(), 1.8),
                    i * 5, y + 0.1, j * 5, 2.4, 0.1, 2.4);
            }
        }
        // DJ booth on a riser
        box(group, mat(0x1a1424), 0, y + 1.5, -26, 10, 1.5, 5);
        box(group, glow(theme.accent, 2.4), 0, y + 3.4, -26, 8, 0.4, 3);
        [-16, 16].forEach(sx => {
            for (let s = 0; s < 3; s++) box(group, mat(0x0e0e12), sx, y + 2 + s * 4, -26, 2.5, 2, 2.5);
        });
        box(group, mat(0x2a1440), 32, y + 2.2, 10, 4, 2.2, 16);
        box(group, glow(0x9b6bff, 1.6), 32, y + 4.5, 10, 4, 0.2, 16);
        for (let i = -2; i <= 2; i++) box(group, glow(0xff2bd0, 2.2), i * 10, y + 11, 0, 0.8, 0.8, 0.8);
    } else if (kind === 'gunstore') {
        box(group, mat(0x33302c, { roughness: 0.85 }), 0, y + 0.06, 0, PLATE_X - 2, 0.06, PLATE_Z - 2);
        for (let i = -1; i <= 1; i++) {
            box(group, mat(0x4a423a), i * 16, y + 1.6, 6, 7, 1.6, 2.5);
            box(group, mat(0xcfe8ff, { transparent: true, opacity: 0.28, roughness: 0.1 }), i * 16, y + 3.4, 6, 7, 1.6, 2.4);
        }
        for (let i = 0; i < 8; i++) {
            box(group, mat(0x22262c, { metalness: 0.6 }), -30 + i * 8, y + 6, -32.5, 2.6, 0.4, 0.6);
            box(group, mat(0x22262c, { metalness: 0.6 }), -30 + i * 8, y + 8.5, -32.5, 2.6, 0.4, 0.6);
        }
        box(group, mat(0x4a423a), 0, y + 2, -18, 18, 2, 2.5);
        box(group, glow(theme.accent, 1.8), 0, y + 5.5, -20, 6, 1.2, 0.2);
    } else if (kind === 'home') {
        // Living room, kitchen counter, bedroom corner and a TV — enough for
        // the house to read as somewhere lived in rather than an empty shell.
        box(group, mat(0x8a6a45, { roughness: 0.9 }), 0, y + 0.06, 0, PLATE_X - 2, 0.06, PLATE_Z - 2);
        // Rug + sofa + coffee table facing a wall-mounted TV
        box(group, mat(0x7a3b46, { roughness: 1.0 }), -12, y + 0.14, 6, 14, 0.06, 10);
        box(group, mat(0x3f4a5a, { roughness: 0.9 }), -12, y + 1.6, 12, 9, 1.6, 3);
        box(group, mat(0x3f4a5a, { roughness: 0.9 }), -12, y + 3.4, 14.4, 9, 1.8, 0.7);
        box(group, mat(0x5a4030, { roughness: 0.7 }), -12, y + 1.1, 4, 4.5, 0.3, 2.5);
        box(group, mat(0x101014, { metalness: 0.4 }), -12, y + 6.5, -2.4, 8, 4.5, 0.4);
        box(group, glow(0x2f6fbf, 0.9), -12, y + 6.5, -2.0, 7.4, 4.0, 0.1);
        // Kitchen run along the east wall
        box(group, mat(0xd8d4c8, { roughness: 0.6 }), 30, y + 2.0, -8, 8, 2.0, 16);
        box(group, mat(0x2b2b31, { metalness: 0.5, roughness: 0.3 }), 30, y + 4.1, -8, 8.3, 0.2, 16.3);
        box(group, mat(0xb8bcc2, { metalness: 0.8, roughness: 0.25 }), 30, y + 5.5, 8, 5, 5.5, 5);
        // Bed in the far corner
        box(group, mat(0x5a4030, { roughness: 0.8 }), -30, y + 1.2, -22, 7, 1.2, 10);
        box(group, mat(0xe8e4dc, { roughness: 0.95 }), -30, y + 2.6, -22, 7.2, 0.6, 10.2);
        box(group, mat(0xf2ece0, { roughness: 0.95 }), -30, y + 3.1, -29, 5, 0.5, 2.5);
        // Dining table and two chairs
        box(group, mat(0x6d4a2c, { roughness: 0.7 }), 10, y + 2.4, -24, 6, 0.3, 4);
        [-3.5, 3.5].forEach(dx => box(group, mat(0x6d4a2c, { roughness: 0.7 }), 10 + dx, y + 1.2, -24, 1.6, 1.2, 1.6));
        // Warm floor lamp
        box(group, glow(theme.accent, 1.4), 4, y + 8, 14, 1.2, 0.8, 1.2);
    }
}
