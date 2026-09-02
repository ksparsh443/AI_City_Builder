// ─────────────────────────────────────────────────────────────────────────────
// Vice-style island layout.
//
// The world is a square island (Chebyshev distance keeps it aligned with the
// 125-unit city block grid), ringed by a beach, then open sea, then a mainland
// mountain range that rises out of the water.
//
//        |x|,|z| →   0 ─────── 2300 ── 2900 ─────── 6300 ─────────── 12000
//                    city         beach    sea          mountains
//
// Every system (terrain mesh, water, boats, minimap, world map, AI spawns)
// derives its geometry from the constants and functions in this file so they
// can never drift apart.
// ─────────────────────────────────────────────────────────────────────────────

export const WORLD = {
    /** City buildings, roads, traffic and pedestrians stay inside this half-extent. */
    CITY_HALF: 2300,
    /** Sand begins here and slopes down into the sea. */
    BEACH_START: 2300,
    /** Waterline — sand meets sea at roughly this distance. */
    SHORE: 2620,
    /** Outer edge of the coastal (high detail) terrain ring. */
    COAST_END: 3600,
    /**
     * Depth of the shelf where the beach ramp ends and where the mountain foot
     * begins. Both the coastal band and the mountain band must meet at this
     * value or the two terrain meshes crack apart at the seam.
     */
    SHELF_DEPTH: -30,
    /** Sea level in world units. The city sits at y = 0, above the water. */
    SEA_LEVEL: -6,
    /** Deepest point of the bay. */
    SEA_FLOOR: -46,
    /** Mountains start rising out of the water here. */
    MOUNT_START: 6300,
    /** Outer edge of the world terrain. */
    MOUNT_END: 12000,
    /** Snow line — peaks above this are capped white. */
    SNOW_LINE: 780,
    /** Tallest achievable peak, used to normalise map shading. */
    PEAK_MAX: 1500,
    /**
     * Where the player is dropped in. Sits on the seafront promenade at the
     * north edge of the city, so the bay, the beach and the mountains beyond
     * are all in view immediately with the city grid at your back. Spawning
     * dead centre put every one of those 2,300+ units away and out of sight.
     */
    SPAWN: { x: 0, z: -2180 },
};

/**
 * Curve of the beach ramp, solved so that the sand is exactly at SEA_LEVEL
 * when the Chebyshev distance reaches SHORE:
 *     -30 · t^E = SEA_LEVEL   where t = (SHORE - BEACH_START) / (COAST_END - BEACH_START)
 * Keeping this derived rather than hand-tuned means moving SHORE or COAST_END
 * cannot silently desync the visible waterline from isWater().
 */
const BEACH_EXPONENT = (() => {
    const t = (WORLD.SHORE - WORLD.BEACH_START) / (WORLD.COAST_END - WORLD.BEACH_START);
    return Math.log(WORLD.SEA_LEVEL / WORLD.SHELF_DEPTH) / Math.log(t);
})();

/** Chebyshev (square) distance from the city centre. */
export function cheb(x: number, z: number): number {
    return Math.max(Math.abs(x), Math.abs(z));
}

/** True when the given world position is open, navigable water. */
export function isWater(x: number, z: number): boolean {
    const c = cheb(x, z);
    return c > WORLD.SHORE + 30 && c < WORLD.MOUNT_START + 120;
}

// ── Deterministic value noise ────────────────────────────────────────────────
// No external noise dependency: a cheap hash lattice with smooth interpolation.
// Deterministic so terrain, colliders and the map always agree.

function hash2(ix: number, iy: number): number {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    h = Math.imul(h ^ (h >> 13), 1274126177);
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number { return t * t * (3 - 2 * t); }

/** Smooth value noise in [0,1]. */
export function noise2(x: number, y: number): number {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/** Fractal Brownian motion — layered noise for natural-looking relief. */
export function fbm(x: number, y: number, octaves = 4): number {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
        sum += noise2(x * freq, y * freq) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.07;
    }
    return sum / norm;
}

/** Ridged noise — sharp crests, the classic mountain-range look. */
export function ridged(x: number, y: number, octaves = 4): number {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
        const n = 1 - Math.abs(noise2(x * freq, y * freq) * 2 - 1);
        sum += n * n * amp;
        norm += amp;
        amp *= 0.52;
        freq *= 2.13;
    }
    return sum / norm;
}

// ── Terrain height field ─────────────────────────────────────────────────────

/**
 * Mountain relief for the mainland ring. Rises out of the sea, peaks in a
 * high band, then rolls off toward the world edge.
 */
export function mountainHeight(x: number, z: number): number {
    const c = cheb(x, z);
    if (c <= WORLD.MOUNT_START) return WORLD.SEA_FLOOR;

    const t = (c - WORLD.MOUNT_START) / (WORLD.MOUNT_END - WORLD.MOUNT_START);
    // Rise fast out of the water, hold a high plateau, ease off at the edge.
    const rolloff = 1 - Math.pow(Math.max(0, t - 0.55) / 0.45, 2) * 0.35;
    const profile = Math.sin(Math.min(1, t * 1.45) * Math.PI * 0.5) * rolloff;

    // Two noise scales: broad massifs plus sharp ridges.
    const massif = fbm(x * 0.00022, z * 0.00022, 4);
    const crest = ridged(x * 0.00075, z * 0.00075, 5);
    const detail = fbm(x * 0.004, z * 0.004, 3) - 0.5;

    // Amplitude is tuned so that ridges where a tall massif and a sharp crest
    // coincide clear SNOW_LINE, while ordinary slopes stay green.
    const amplitude = 420 + massif * 1900;
    const h = profile * amplitude * (0.30 + crest * 1.25) + detail * 45 * profile;

    // Blend the very foot of the range into the shelf the bay floor rises back
    // to, so there is no cliff popping straight out of the water.
    const footBlend = Math.min(1, t * 6);
    return WORLD.SHELF_DEPTH * (1 - footBlend) + h * footBlend;
}

/**
 * Height of the ground at any world position, in world units.
 * Flat 0 across the city, sloping sand at the coast, a sea floor under the bay,
 * then a ridged mountain range on the far mainland.
 */
export function terrainHeight(x: number, z: number): number {
    const c = cheb(x, z);

    // City plateau — perfectly flat so the block grid and roads stay level.
    if (c <= WORLD.BEACH_START) return 0;

    // Beach: gentle sand ramp from the promenade down past the waterline.
    if (c <= WORLD.COAST_END) {
        const t = (c - WORLD.BEACH_START) / (WORLD.COAST_END - WORLD.BEACH_START);
        const dune = (fbm(x * 0.004, z * 0.004, 3) - 0.5) * 5 * (1 - t);
        // Ramps 0 → -30, matching the sea floor at COAST_END. The exponent is
        // chosen so the sand crosses SEA_LEVEL exactly at SHORE, which is where
        // isWater(), the surf line and the radar all place the waterline.
        return WORLD.SHELF_DEPTH * Math.pow(t, BEACH_EXPONENT) + dune;
    }

    // Sea floor: deepens toward the middle of the bay, then shallows into the
    // mountain foot so boats can beach on the far shore.
    if (c <= WORLD.MOUNT_START) {
        const t = (c - WORLD.COAST_END) / (WORLD.MOUNT_START - WORLD.COAST_END);
        // Bows down to SEA_FLOOR mid-bay and returns to SHELF_DEPTH at both
        // ends, so it meets the beach ramp and the mountain foot exactly.
        const bowl = Math.sin(t * Math.PI);
        const ripple = (fbm(x * 0.0015, z * 0.0015, 3) - 0.5) * 14;
        return WORLD.SHELF_DEPTH + (WORLD.SEA_FLOOR - WORLD.SHELF_DEPTH) * bowl + ripple * bowl;
    }

    return mountainHeight(x, z);
}

// ── Terrain shading ──────────────────────────────────────────────────────────

function mix(a: number[], b: number[], t: number): [number, number, number] {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** RGB triple (0-1) for a terrain vertex, based on height and shore proximity. */
export function terrainColor(height: number, c: number): [number, number, number] {
    // Snow caps
    if (height > WORLD.SNOW_LINE) {
        const t = Math.min(1, (height - WORLD.SNOW_LINE) / 420);
        return mix([0.72, 0.75, 0.80], [1.0, 1.0, 1.0], t);
    }
    // Bare rock — cool violet-grey, matches the sunset grade
    if (height > 300) {
        const t = (height - 300) / (WORLD.SNOW_LINE - 300);
        return mix([0.34, 0.28, 0.34], [0.64, 0.62, 0.70], t);
    }
    // Vegetated lower slopes
    if (height > 30) {
        const t = (height - 30) / 270;
        return mix([0.22, 0.34, 0.22], [0.36, 0.30, 0.34], t);
    }
    // Dry sand above the waterline
    if (height > WORLD.SEA_LEVEL + 1.5) {
        const t = Math.min(1, (height - WORLD.SEA_LEVEL) / 34);
        // Bright Vice sand near the city, duller on the far mainland
        const near = c < WORLD.COAST_END ? 1 : 0.75;
        return mix([0.86 * near, 0.78 * near, 0.60 * near], [0.62, 0.60, 0.46], t);
    }
    // Wet sand right at the waterline
    if (height > WORLD.SEA_LEVEL - 6) {
        return [0.60, 0.56, 0.44];
    }
    // Submerged: shallow turquoise bed → deep blue
    const t = Math.min(1, (WORLD.SEA_LEVEL - height) / 46);
    return mix([0.30, 0.44, 0.44], [0.05, 0.11, 0.22], t);
}

// ── Named places (used by the world map and fast travel) ─────────────────────

export interface WorldPlace { name: string; x: number; z: number; kind: 'peak' | 'beach' | 'marina' | 'district'; }

export const WORLD_PLACES: WorldPlace[] = [
    { name: 'Neon Bay Beach',    x: 0,     z: 2500,  kind: 'beach'   },
    { name: 'Sunset Strand',     x: 2500,  z: 0,     kind: 'beach'   },
    { name: 'Vice Marina',       x: -2520, z: 420,   kind: 'marina'  },
    { name: 'Gradient Pier',     x: 0,     z: -2520, kind: 'marina'  },
    { name: 'Mount Backprop',    x: 0,     z: 8600,  kind: 'peak'    },
    { name: 'Tensor Ridge',      x: 8600,  z: 0,     kind: 'peak'    },
    { name: 'Mount Transformer', x: -8600, z: 0,     kind: 'peak'    },
    { name: 'Gradient Peaks',    x: 0,     z: -8600, kind: 'peak'    },
    { name: 'Downtown Core',     x: 0,     z: 0,     kind: 'district'},
];
