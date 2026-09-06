import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Helper: safely merge, fall back to simple box
function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const nonIndexed = geos.map(g => (g.index ? g.toNonIndexed() : g));
    return mergeGeometries(nonIndexed) ?? new THREE.BoxGeometry(10, 10, 10);
}

export class BuildingBuilder {


    // ── Phase 3/5/12/19 buildings ────────────────────────────────────
    // These follow the same conventions as the originals: geometry sits on
    // y=0, roughly 10-14 units wide, and is scaled per-type by Renderer.BLDG_XZ.

    /** Gas plant — turbine hall, twin stacks, cooling tower. */
    static createPowerPlant(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const hall = new THREE.BoxGeometry(14, 7, 10); hall.translate(0, 3.5, 0); g.push(hall);
        for (const x of [-3.5, 3.5]) {
            const stack = new THREE.CylinderGeometry(1.3, 1.7, 20, 12);
            stack.translate(x, 10, -3); g.push(stack);
            const cap = new THREE.CylinderGeometry(1.6, 1.3, 1.2, 12);
            cap.translate(x, 20.4, -3); g.push(cap);
        }
        // Hyperboloid cooling tower, approximated with a wide cone frustum.
        const tower = new THREE.CylinderGeometry(3.6, 4.6, 13, 16, 1, true);
        tower.translate(5, 6.5, 5); g.push(tower);
        const turbine = new THREE.BoxGeometry(4, 2, 4); turbine.translate(-5, 8, 4); g.push(turbine);
        return merge(g);
    }

    /** Solar array — tilted panel ranks on a low plinth, with an inverter shed. */
    static createSolarFarm(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const pad = new THREE.BoxGeometry(16, 0.5, 16); pad.translate(0, 0.25, 0); g.push(pad);
        for (let row = -6; row <= 6; row += 3) {
            const panel = new THREE.BoxGeometry(14, 0.25, 2.4);
            panel.rotateX(-Math.PI / 7);
            panel.translate(0, 1.9, row); g.push(panel);
            for (const x of [-5, 0, 5]) {
                const leg = new THREE.BoxGeometry(0.3, 1.6, 0.3);
                leg.translate(x, 0.9, row); g.push(leg);
            }
        }
        const shed = new THREE.BoxGeometry(3, 2.6, 3); shed.translate(7, 1.3, -7); g.push(shed);
        return merge(g);
    }

    /** Fusion reactor — containment torus in a domed hall. */
    static createFusionPlant(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const base = new THREE.CylinderGeometry(9, 10, 5, 24); base.translate(0, 2.5, 0); g.push(base);
        const dome = new THREE.SphereGeometry(8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
        dome.translate(0, 5, 0); g.push(dome);
        const torus = new THREE.TorusGeometry(5, 1.3, 10, 24);
        torus.rotateX(Math.PI / 2); torus.translate(0, 8, 0); g.push(torus);
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const coil = new THREE.BoxGeometry(1, 5, 1);
            coil.translate(Math.cos(a) * 7.4, 4, Math.sin(a) * 7.4); g.push(coil);
        }
        return merge(g);
    }

    /** Residential block — balconied slab with a stair core. */
    static createHousing(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const slab = new THREE.BoxGeometry(12, 26, 9); slab.translate(0, 13, 0); g.push(slab);
        const core = new THREE.BoxGeometry(3.5, 30, 3.5); core.translate(-7, 15, 0); g.push(core);
        // Balcony bands read as floors from street level.
        for (let y = 4; y < 26; y += 3.2) {
            const band = new THREE.BoxGeometry(12.8, 0.4, 9.8); band.translate(0, y, 0); g.push(band);
        }
        const roof = new THREE.BoxGeometry(9, 1.4, 6); roof.translate(0, 26.7, 0); g.push(roof);
        const tank = new THREE.CylinderGeometry(1.2, 1.2, 2.4, 10); tank.translate(3, 28.6, 0); g.push(tank);
        return merge(g);
    }

    /** Arcology — a stepped megastructure with a planted terrace on each tier. */
    static createArcology(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const tiers = 5;
        for (let i = 0; i < tiers; i++) {
            const w = 20 - i * 3.2;
            const h = 11;
            const body = new THREE.CylinderGeometry(w * 0.62, w * 0.72, h, 8);
            body.translate(0, 5.5 + i * h, 0); g.push(body);
            // Terrace lip, which is what makes it read as inhabited rather than solid.
            const lip = new THREE.CylinderGeometry(w * 0.74, w * 0.74, 0.7, 8);
            lip.translate(0, i * h + 11, 0); g.push(lip);
        }
        const spire = new THREE.ConeGeometry(2.2, 12, 8); spire.translate(0, 61, 0); g.push(spire);
        return merge(g);
    }

    /** Transit hub — vaulted concourse over a platform deck. */
    static createTransitHub(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const deck = new THREE.BoxGeometry(20, 1.5, 12); deck.translate(0, 0.75, 0); g.push(deck);
        const vault = new THREE.CylinderGeometry(6, 6, 18, 16, 1, false, 0, Math.PI);
        vault.rotateZ(Math.PI / 2); vault.rotateY(Math.PI / 2);
        vault.translate(0, 6, 0); g.push(vault);
        for (const x of [-8, 0, 8]) {
            const col = new THREE.BoxGeometry(1, 6, 1); col.translate(x, 3, -5.5); g.push(col);
            const col2 = new THREE.BoxGeometry(1, 6, 1); col2.translate(x, 3, 5.5); g.push(col2);
        }
        const sign = new THREE.BoxGeometry(10, 2, 0.4); sign.translate(0, 12.5, 0); g.push(sign);
        return merge(g);
    }

    /** AGI Core — a monolith inside a ring of pylons. */
    static createAGICore(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const plinth = new THREE.CylinderGeometry(14, 16, 4, 32); plinth.translate(0, 2, 0); g.push(plinth);
        const monolith = new THREE.BoxGeometry(7, 52, 7); monolith.translate(0, 30, 0); g.push(monolith);
        // Counter-rotating rings, frozen as geometry.
        for (const [r, y, tilt] of [[11, 22, 0], [9, 34, Math.PI / 5], [7, 46, -Math.PI / 6]] as const) {
            const ring = new THREE.TorusGeometry(r, 0.7, 8, 32);
            ring.rotateX(Math.PI / 2 + tilt); ring.translate(0, y, 0); g.push(ring);
        }
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const pylon = new THREE.ConeGeometry(1.1, 14, 6);
            pylon.translate(Math.cos(a) * 13, 11, Math.sin(a) * 13); g.push(pylon);
        }
        const apex = new THREE.OctahedronGeometry(3.4); apex.translate(0, 59, 0); g.push(apex);
        return merge(g);
    }

    /** Small commercial office block — stepped façade with setbacks */
    static createSmallModel(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Ground floor podium (wide)
        const podium = new THREE.BoxGeometry(10, 4, 10); podium.translate(0, 2, 0); g.push(podium);
        // Mid tower
        const mid = new THREE.BoxGeometry(8, 10, 8); mid.translate(0, 9, 0); g.push(mid);
        // Upper setback
        const upper = new THREE.BoxGeometry(6, 8, 6); upper.translate(0, 18, 0); g.push(upper);
        // Mechanical penthouse
        const mech = new THREE.BoxGeometry(4, 2, 4); mech.translate(0, 23, 0); g.push(mech);
        // Antenna
        const ant = new THREE.CylinderGeometry(0.08, 0.08, 4, 6); ant.translate(1.5, 26, 1.5); g.push(ant);
        return merge(g);
    }

    /** GPU Cluster — industrial cube with cooling fins and exhaust stacks */
    static createGPUCluster(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Main cube body
        const body = new THREE.BoxGeometry(10, 16, 10); body.translate(0, 8, 0); g.push(body);
        // Horizontal cooling fins (5 fins up the sides)
        for (let i = 0; i < 5; i++) {
            const fin = new THREE.BoxGeometry(12, 0.6, 12); fin.translate(0, 3 + i * 2.5, 0); g.push(fin);
        }
        // Exhaust towers on top
        for (let i = -1; i <= 1; i++) {
            const stack = new THREE.CylinderGeometry(0.8, 1.0, 5, 8);
            stack.translate(i * 3, 18.5, 0); g.push(stack);
        }
        // Vents on sides
        const vent1 = new THREE.BoxGeometry(0.5, 4, 8); vent1.translate(5.25, 10, 0); g.push(vent1);
        const vent2 = vent1.clone(); vent2.translate(-10.5, 0, 0); g.push(vent2);
        return merge(g);
    }

    /** Research Lab — elegant capsule dome with observatory deck */
    static createResearchLab(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Wide base ring
        const base = new THREE.CylinderGeometry(6, 7, 3, 12); base.translate(0, 1.5, 0); g.push(base);
        // Tapered shaft
        const shaft = new THREE.CylinderGeometry(4, 6, 14, 12); shaft.translate(0, 10, 0); g.push(shaft);
        // Observation dome
        const dome = new THREE.SphereGeometry(4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        dome.translate(0, 17, 0); g.push(dome);
        // Antenna mast
        const mast = new THREE.CylinderGeometry(0.1, 0.3, 6, 6); mast.translate(0, 23, 0); g.push(mast);
        // Satellite dish
        const dish = new THREE.SphereGeometry(1.5, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        dish.rotateX(-Math.PI / 4); dish.translate(2, 22, 2); g.push(dish);
        return merge(g);
    }

    /** Data Centre — low flat warehouse with server bay detail */
    static createDataCenter(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Main hall (long low building)
        const hall = new THREE.BoxGeometry(10, 6, 14); hall.translate(0, 3, 0); g.push(hall);
        // Raised entry block
        const entry = new THREE.BoxGeometry(6, 8, 4); entry.translate(0, 4, -9); g.push(entry);
        // Rooftop HVAC units
        for (let i = -3; i <= 3; i += 2) {
            const hvac = new THREE.BoxGeometry(2, 1.5, 2); hvac.translate(i, 7, 2); g.push(hvac);
        }
        // Power conduit on side
        const conduit = new THREE.CylinderGeometry(0.4, 0.4, 10, 8);
        conduit.rotateZ(Math.PI / 2); conduit.translate(0, 1.5, 7); g.push(conduit);
        return merge(g);
    }

    /** LLM Tower — slender tapered supertall with structural crown */
    static createLLMTower(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Podium base
        const podium = new THREE.BoxGeometry(10, 5, 10); podium.translate(0, 2.5, 0); g.push(podium);
        // Primary shaft — tapers from 8→4 over 70 units
        const shaft = new THREE.CylinderGeometry(4, 6, 70, 8); shaft.translate(0, 40, 0); g.push(shaft);
        // Crown ring 1
        const ring1 = new THREE.TorusGeometry(7, 0.5, 8, 32);
        ring1.rotateX(Math.PI / 2); ring1.translate(0, 58, 0); g.push(ring1);
        // Crown ring 2 (smaller, higher)
        const ring2 = new THREE.TorusGeometry(5, 0.4, 8, 32);
        ring2.rotateX(Math.PI / 2); ring2.translate(0, 68, 0); g.push(ring2);
        // Needle spire
        const spire = new THREE.CylinderGeometry(0.15, 1.5, 20, 8); spire.translate(0, 85, 0); g.push(spire);
        return merge(g);
    }

    /** VLM Villa — stepped terraced residence with garden levels */
    static createVLMVilla(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Ground floor (widest)
        const f1 = new THREE.BoxGeometry(10, 4, 10); f1.translate(0, 2, 0); g.push(f1);
        // Level 2 setback
        const f2 = new THREE.BoxGeometry(8, 4, 8); f2.translate(0, 6, 0); g.push(f2);
        // Level 3
        const f3 = new THREE.BoxGeometry(6, 4, 6); f3.translate(0, 10, 0); g.push(f3);
        // Roof tower
        const tower = new THREE.BoxGeometry(3, 5, 3); tower.translate(0, 14.5, 0); g.push(tower);
        // Glass atrium wing
        const wing = new THREE.BoxGeometry(3, 6, 10); wing.translate(6.5, 3, 0); g.push(wing);
        return merge(g);
    }

    /** Inference Factory — wide industrial with multiple stacks */
    static createInferenceFactory(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Factory floor
        const floor = new THREE.BoxGeometry(10, 5, 10); floor.translate(0, 2.5, 0); g.push(floor);
        // Barrel vault roof (approximate with box)
        const roof = new THREE.BoxGeometry(10, 2, 12); roof.translate(0, 6, 0); g.push(roof);
        // Four chimneys
        const positions = [[-3, 0, -3], [3, 0, -3], [-3, 0, 3], [3, 0, 3]] as const;
        for (const [cx, , cz] of positions) {
            const stack = new THREE.CylinderGeometry(0.7, 1.0, 12, 8);
            stack.translate(cx, 10, cz); g.push(stack);
        }
        // Loading dock overhang
        const dock = new THREE.BoxGeometry(8, 1, 3); dock.translate(0, 4, 6.5); g.push(dock);
        return merge(g);
    }

    /** Agent Hub — geodesic dome on a drum base */
    static createAgentHub(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Drum pedestal
        const drum = new THREE.CylinderGeometry(6, 7, 4, 16); drum.translate(0, 2, 0); g.push(drum);
        // Hemisphere dome
        const dome = new THREE.SphereGeometry(6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        dome.translate(0, 4, 0); g.push(dome);
        // Orbiting data ring
        const ring = new THREE.TorusGeometry(8, 0.4, 8, 48);
        ring.rotateX(Math.PI / 2); ring.translate(0, 8, 0); g.push(ring);
        // Central antenna
        const ant = new THREE.CylinderGeometry(0.1, 0.3, 8, 6); ant.translate(0, 14, 0); g.push(ant);
        return merge(g);
    }

    /** Singularity Nexus — abstract cosmic sculpture on a massive plinth */
    static createSingularityNexus(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Massive plinth
        const plinth = new THREE.BoxGeometry(10, 6, 10); plinth.translate(0, 3, 0); g.push(plinth);
        // Tapering obelisk shaft
        const shaft = new THREE.CylinderGeometry(1, 4, 30, 4); shaft.translate(0, 21, 0); g.push(shaft);
        // Central polyhedron
        const oct = new THREE.OctahedronGeometry(6); oct.translate(0, 44, 0); g.push(oct);
        // Outer containment shell
        const shell = new THREE.IcosahedronGeometry(8, 0); shell.translate(0, 44, 0); g.push(shell);
        // Three orbiting rings at different angles
        const r1 = new THREE.TorusGeometry(10, 0.3, 8, 48); r1.translate(0, 44, 0); g.push(r1);
        const r2 = new THREE.TorusGeometry(10, 0.3, 8, 48);
        r2.rotateX(Math.PI / 3); r2.translate(0, 44, 0); g.push(r2);
        const r3 = new THREE.TorusGeometry(10, 0.3, 8, 48);
        r3.rotateX(-Math.PI / 3); r3.translate(0, 44, 0); g.push(r3);
        return merge(g);
    }

    /** Neural Landmark — iconic torus-knot monument */
    static createLandmark(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        // Hexagonal plinth
        const base = new THREE.CylinderGeometry(7, 9, 6, 6); base.translate(0, 3, 0); g.push(base);
        // Stepped pedestal
        const ped = new THREE.CylinderGeometry(4, 7, 4, 8); ped.translate(0, 8, 0); g.push(ped);
        // Torus-knot sculpture
        const knot = new THREE.TorusKnotGeometry(5, 1, 128, 16, 3, 5);
        knot.translate(0, 22, 0); g.push(knot);
        // Satellite dishes at corners
        for (let i = 0; i < 4; i++) {
            const angle = (i / 4) * Math.PI * 2;
            const dish = new THREE.SphereGeometry(1.5, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
            dish.rotateX(-Math.PI / 3);
            dish.translate(Math.cos(angle) * 9, 18, Math.sin(angle) * 9);
            g.push(dish);
        }
        return merge(g);
    }

    /** Background city fill buildings — 4 distinct silhouettes, all ~1×1×3h base */
    static createPixelBuilding(style = 0): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        if (style === 0) {
            // Obelisk
            const body = new THREE.CylinderGeometry(0.3, 0.5, 3, 4); body.translate(0, 1.5, 0); g.push(body);
            const base = new THREE.BoxGeometry(1, 0.3, 1); base.translate(0, 0.15, 0); g.push(base);
            const tip  = new THREE.CylinderGeometry(0, 0.15, 0.5, 4); tip.translate(0, 3.25, 0); g.push(tip);
        } else if (style === 1) {
            // Stepped tower
            for (let i = 0; i < 4; i++) {
                const w = 1.0 - i * 0.15;
                const tier = new THREE.BoxGeometry(w, 0.7, w); tier.translate(0, 0.35 + i * 0.75, 0); g.push(tier);
            }
        } else if (style === 2) {
            // Twin towers
            const base2 = new THREE.BoxGeometry(1, 0.2, 0.8); base2.translate(0, 0.1, 0); g.push(base2);
            const t1 = new THREE.BoxGeometry(0.35, 2.5, 0.35); t1.translate(0.28, 1.45, 0); g.push(t1);
            const t2 = new THREE.BoxGeometry(0.35, 1.8, 0.35); t2.translate(-0.28, 1.1, 0); g.push(t2);
        } else {
            // Thin blade
            const blade = new THREE.BoxGeometry(0.8, 3.5, 0.15); blade.translate(0, 1.75, 0); g.push(blade);
            const base3 = new THREE.BoxGeometry(1, 0.15, 0.5); base3.translate(0, 0.075, 0); g.push(base3);
            const top3  = new THREE.BoxGeometry(0.4, 0.4, 0.25); top3.translate(0, 3.7, 0); g.push(top3);
        }
        return merge(g);
    }

    /** Cyber tree — trunk + three cone tiers + glowing tip */
    /**
     * Detailed mid-rise infill block, 12 units square.
     *
     * The city's towers are instanced at 3-5x scale, which stretches their
     * detail into mush at street level. These are modelled at their true size
     * and never scaled, so the floor bands, window mullions, parapet and
     * rooftop clutter all stay crisp when you walk past them.
     */
    static createMidRise(floors: number, style = 0): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const FH = 4;                     // floor height
        const W = 6;                      // half-width
        const h = floors * FH;

        // Main shaft
        const body = new THREE.BoxGeometry(W * 2, h, W * 2);
        body.translate(0, h / 2, 0); g.push(body);

        // Ground-floor shopfront: slightly proud, with a canopy over the pavement
        const podium = new THREE.BoxGeometry(W * 2 + 0.6, FH * 0.9, W * 2 + 0.6);
        podium.translate(0, FH * 0.45, 0); g.push(podium);
        const canopy = new THREE.BoxGeometry(W * 2 + 2.4, 0.3, 1.6);
        canopy.translate(0, FH * 0.95, W + 0.9); g.push(canopy);

        // Floor bands — the single strongest cue that a box is a building
        for (let f = 1; f < floors; f++) {
            const band = new THREE.BoxGeometry(W * 2 + 0.5, 0.35, W * 2 + 0.5);
            band.translate(0, f * FH, 0); g.push(band);
        }

        // Vertical window mullions on all four faces
        const MULLIONS = 4;
        for (let i = 0; i < MULLIONS; i++) {
            const off = -W + 1.6 + i * ((W * 2 - 3.2) / (MULLIONS - 1));
            for (const [dx, dz, rot] of [[0, W, 0], [0, -W, 0], [W, 0, 1], [-W, 0, 1]] as const) {
                const fin = new THREE.BoxGeometry(rot ? 0.5 : 0.35, h - FH, rot ? 0.35 : 0.5);
                fin.translate(rot ? dx : off, FH + (h - FH) / 2, rot ? off : dz);
                g.push(fin);
            }
        }

        // Corner pilasters, so the silhouette is not a bare cube
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
            const col = new THREE.BoxGeometry(0.8, h, 0.8);
            col.translate(sx * W, h / 2, sz * W); g.push(col);
        }

        // Parapet around the roof
        for (const [dx, dz, longX] of [[0, W, 1], [0, -W, 1], [W, 0, 0], [-W, 0, 0]] as const) {
            const p = new THREE.BoxGeometry(longX ? W * 2 + 1 : 0.5, 1.4, longX ? 0.5 : W * 2 + 1);
            p.translate(dx, h + 0.7, dz); g.push(p);
        }

        // Rooftop clutter: plant room, tank, aerial, vent. Varies by style so a
        // row of these does not read as copy-paste.
        const plant = new THREE.BoxGeometry(4, 2.2, 3);
        plant.translate(style % 2 ? 1.5 : -1.5, h + 1.1, 0); g.push(plant);
        if (style % 3 !== 2) {
            const tank = new THREE.CylinderGeometry(1.3, 1.3, 2.6, 8);
            tank.translate(-2.5, h + 1.3, 2.5); g.push(tank);
            for (const lx of [-3.4, -1.6]) {
                const leg = new THREE.BoxGeometry(0.25, 1.2, 0.25);
                leg.translate(lx, h + 0.6, 2.5); g.push(leg);
            }
        }
        if (style % 2 === 0) {
            const mast = new THREE.CylinderGeometry(0.12, 0.12, 5, 6);
            mast.translate(3, h + 2.5, -3); g.push(mast);
        }
        const vent = new THREE.BoxGeometry(1.4, 0.9, 1.4);
        vent.translate(3.2, h + 0.45, 3.2); g.push(vent);

        return merge(g);
    }

    static createCyberTree(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const trunk = new THREE.CylinderGeometry(0.3, 0.5, 9, 6); trunk.translate(0, 4.5, 0); g.push(trunk);
        const t1 = new THREE.ConeGeometry(3.5, 4.5, 7);  t1.translate(0, 12.5, 0); g.push(t1);
        const t2 = new THREE.ConeGeometry(2.6, 4.0, 7);  t2.translate(0, 16.5, 0); g.push(t2);
        const t3 = new THREE.ConeGeometry(1.6, 3.5, 7);  t3.translate(0, 20.0, 0); g.push(t3);
        const tip = new THREE.SphereGeometry(0.5, 7, 5);  tip.translate(0, 23.0, 0); g.push(tip);
        return merge(g);
    }

    /** Realistic deciduous tree — brown trunk + layered green canopy (vertex-coloured). */
    static createRealisticTree(): THREE.BufferGeometry {
        const paint = (geo: THREE.BufferGeometry, hex: number) => {
            const g = geo.index ? geo.toNonIndexed() : geo;
            const c = new THREE.Color(hex);
            const n = g.attributes.position.count;
            const col = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b; }
            g.setAttribute('color', new THREE.BufferAttribute(col, 3));
            return g;
        };
        const g: THREE.BufferGeometry[] = [];
        const bark = 0x5a3d24;
        const greens = [0x2f6b2f, 0x3c7d33, 0x4e8c3a];
        const trunk = new THREE.CylinderGeometry(0.6, 0.9, 9, 7); trunk.translate(0, 4.5, 0); g.push(paint(trunk, bark));
        // Rounded canopy from overlapping icospheres
        const blobs: [number, number, number, number, number][] = [
            [4.6, 0, 11, 0, 0], [3.4, -3, 10, 1, 1], [3.4, 3, 10.5, -1, 0],
            [3.2, 1, 13.5, 1, 2], [3.0, 0, 9.5, 3, 1],
        ];
        blobs.forEach(([r, x, y, z, ci]) => {
            const s = new THREE.IcosahedronGeometry(r, 0); s.translate(x, y, z);
            g.push(paint(s, greens[ci % greens.length]));
        });
        return merge(g);
    }

    /** Park grass patch — flat green tile with slight bevel. */
    static createGrassPatch(size: number): THREE.BufferGeometry {
        const geo = new THREE.BoxGeometry(size, 0.4, size);
        geo.translate(0, 0.2, 0);
        const g = geo.toNonIndexed();
        const c = new THREE.Color(0x356b2f);
        const n = g.attributes.position.count;
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return g;
    }

    /** Fence/barrier geometry for plot boundaries */
    static createFence(width: number, depth: number): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const pillar = new THREE.BoxGeometry(1, 15, 1);
        // Four corner pillars
        [[width/2-1, -depth/2+1], [-width/2+1, -depth/2+1],
         [width/2-1,  depth/2-1], [-width/2+1,  depth/2-1]].forEach(([x, z]) => {
            const p = pillar.clone(); p.translate(x, 7.5, z); g.push(p);
        });
        // Top rails
        const hRail = new THREE.BoxGeometry(width, 0.5, 0.5);
        const hr1 = hRail.clone(); hr1.translate(0, 14, -depth/2+1); g.push(hr1);
        const hr2 = hRail.clone(); hr2.translate(0, 14,  depth/2-1); g.push(hr2);
        const vRail = new THREE.BoxGeometry(0.5, 0.5, depth);
        const vr1 = vRail.clone(); vr1.translate( width/2-1, 14, 0); g.push(vr1);
        const vr2 = vRail.clone(); vr2.translate(-width/2+1, 14, 0); g.push(vr2);
        return merge(g);
    }
}
