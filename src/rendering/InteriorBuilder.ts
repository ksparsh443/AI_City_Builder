import * as THREE from 'three';
import { BuildingType } from '../buildings/BuildingTypes';

const W = 120, D = 120, H = 40;

function box(w: number, h: number, d: number, color: number, emissive = 0x000000, ei = 0): THREE.Mesh {
    return new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.6, metalness: 0.3 })
    );
}

function shell(g: THREE.Group, floorCol: number, wallCol: number) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
        new THREE.MeshStandardMaterial({ color: floorCol, roughness: 0.8, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2;
    g.add(floor);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(W, H, D),
        new THREE.MeshStandardMaterial({ color: wallCol, side: THREE.BackSide, roughness: 0.9 }));
    walls.position.y = H / 2;
    g.add(walls);
}

function ambientPt(g: THREE.Group, color: number, intensity: number) {
    const l = new THREE.PointLight(color, intensity, W * 2);
    l.position.set(0, H - 5, 0);
    g.add(l);
    const l2 = new THREE.PointLight(color, intensity * 0.4, W);
    l2.position.set(-W / 3, H - 5, D / 3);
    g.add(l2);
}

/** Exit portal — glowing green door at one wall. Player walks to H key to leave. */
function exitPortal(g: THREE.Group) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(8, 14),
        new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x00ff88, emissiveIntensity: 2.0, transparent: true, opacity: 0.85 }));
    door.position.set(0, 7, -D / 2 + 0.5);
    g.add(door);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(10, 16, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x00ff88, emissiveIntensity: 1.0, transparent: true, opacity: 0.4 }));
    frame.position.set(0, 8, -D / 2 + 0.8);
    g.add(frame);

    const exitLight = new THREE.PointLight(0x00ff88, 20, 30);
    exitLight.position.set(0, 10, -D / 2 + 5);
    g.add(exitLight);
}

// ── Building-type interiors ─────────────────────────────────────────

function dataCenter(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x0a0a12, 0x0d0d1a);
    ambientPt(g, 0x2244ff, 60);

    // Raised tile floor
    for (let x = -55; x <= 55; x += 10) {
        for (let z = -55; z <= 55; z += 10) {
            const tile = box(9.4, 0.4, 9.4, 0x111128);
            tile.position.set(x, 0.2, z);
            g.add(tile);
        }
    }

    // Server racks in rows
    for (let row = -40; row <= 40; row += 22) {
        for (let col = -48; col <= 48; col += 13) {
            const rack = box(7, 22, 11, 0x111111);
            rack.position.set(col, 11, row);
            g.add(rack);
            // LED strips
            const led = box(6.5, 0.4, 0.3, 0x002299, 0x0044ff, 2.5);
            led.position.set(col, 1, row - 5.6);
            g.add(led);
            // Status lights
            for (let y = 3; y < 21; y += 2.2) {
                const blink = box(0.5, 0.3, 0.15, 0x00ff00, 0x00ff44, Math.random() > 0.25 ? 3 : 0);
                blink.position.set(col + 2.8, y, row - 5.65);
                g.add(blink);
            }
        }
    }

    // Cold-aisle ceiling strips
    for (let row = -40; row <= 40; row += 22) {
        const strip = box(W - 15, 0.3, 1.5, 0x0044ff, 0x0066ff, 1.5);
        strip.position.set(0, H - 1, row);
        g.add(strip);
    }

    // Overhead cable tray
    const tray = box(W - 10, 1, 3, 0x1a1a22);
    tray.position.set(0, H - 4, 0);
    g.add(tray);

    exitPortal(g);
    return g;
}

function gpuCluster(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x080808, 0x0f0f0f);
    ambientPt(g, 0xff5500, 80);

    // Wall-to-wall GPU racks
    for (let side of [-1, 1]) {
        for (let z = -48; z <= 48; z += 16) {
            const rack = box(10, 24, 14, 0x111111);
            rack.position.set(side * 50, 12, z);
            g.add(rack);
            for (let y = 3; y < 22; y += 3.2) {
                const gpu = box(9, 2.6, 1.2, 0x1a1a33, 0x0022ff, 0.6);
                gpu.position.set(side * 50, y, z - 6.5);
                g.add(gpu);
                // Fan grills
                const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.3, 12),
                    new THREE.MeshStandardMaterial({ color: 0x333333 }));
                fan.rotation.x = Math.PI / 2;
                fan.position.set(side * (50 - 3.5), y, z);
                g.add(fan);
            }
        }
    }

    // Center cooling units
    for (let x = -25; x <= 25; x += 25) {
        const cooler = box(14, 20, 16, 0x181818);
        cooler.position.set(x, 10, 20);
        g.add(cooler);
        const fanUnit = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 2, 16),
            new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 }));
        fanUnit.rotation.x = Math.PI / 2;
        fanUnit.position.set(x, 14, 12.1);
        g.add(fanUnit);
        const fanGlow = new THREE.PointLight(0x0044ff, 10, 20);
        fanGlow.position.set(x, 14, 12);
        g.add(fanGlow);
    }

    // Floor hazard stripes
    for (let x = -50; x <= 50; x += 18) {
        const stripe = box(1.2, 0.1, D - 15, 0xff6600, 0xff6600, 0.5);
        stripe.position.set(x, 0.06, 0);
        g.add(stripe);
    }

    // Temp readout panels
    for (let z = -30; z <= 30; z += 20) {
        const panel = box(5, 7, 0.4, 0x000000, 0xff4400, 1.2);
        panel.position.set(0, 14, z);
        g.add(panel);
    }

    exitPortal(g);
    return g;
}

function researchLab(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0xe8e8f0, 0xf2f2ff);
    ambientPt(g, 0xffffff, 120);

    // Workbench rows
    for (const row of [-30, 15]) {
        for (let col = -45; col <= 45; col += 22) {
            const bench = box(18, 4, 8, 0xfafafa);
            bench.position.set(col, 2, row);
            g.add(bench);
            // Monitor
            const monitor = box(9, 7, 0.5, 0x111111, 0x00aaff, 0.9);
            monitor.position.set(col, 7.5, row - 4);
            g.add(monitor);
            // Lab equipment
            const equip = box(4, 4, 4, 0xddddee);
            equip.position.set(col + 6, 6, row + 1);
            g.add(equip);
            // Beaker
            const beaker = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.8, 4, 8),
                new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: 0.4, roughness: 0 }));
            beaker.position.set(col - 5, 6, row);
            g.add(beaker);
        }
    }

    // Central holographic globe
    const pedestal = box(6, 2, 6, 0xe0e0e8);
    pedestal.position.set(0, 1, -10);
    g.add(pedestal);
    const holoGlobe = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 8),
        new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 0.8, transparent: true, opacity: 0.18, wireframe: true }));
    holoGlobe.position.set(0, 11, -10);
    g.add(holoGlobe);
    const holoCore = new THREE.Mesh(new THREE.SphereGeometry(2, 12, 8),
        new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 2.0, transparent: true, opacity: 0.6 }));
    holoCore.position.set(0, 11, -10);
    g.add(holoCore);
    const holoLight = new THREE.PointLight(0x00ffff, 30, 40);
    holoLight.position.set(0, 14, -10);
    g.add(holoLight);

    // Whiteboard
    const wb = box(26, 14, 0.5, 0xffffff);
    wb.position.set(-40, 12, -57);
    g.add(wb);

    exitPortal(g);
    return g;
}

function office(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0xbbbbcc, 0x7788aa);
    ambientPt(g, 0xfff0cc, 90);

    // Desk grid
    for (let row = -3; row <= 2; row++) {
        for (let col = -3; col <= 3; col++) {
            if (Math.abs(row) === 3 && Math.abs(col) === 3) continue;
            const desk = box(11, 2.5, 7, 0x6B3A2A);
            desk.position.set(col * 17, 1.25, row * 15 + 18);
            g.add(desk);
            const monitor = box(6, 5, 0.4, 0x111111, 0x4499ff, 0.7);
            monitor.position.set(col * 17, 5.5, row * 15 + 14.5);
            g.add(monitor);
            const chair = box(5, 4, 5, 0x1a1a1a);
            chair.position.set(col * 17, 2, row * 15 + 24);
            g.add(chair);
        }
    }

    // Reception
    const reception = box(32, 5, 10, 0x3a3a4a);
    reception.position.set(0, 2.5, -42);
    g.add(reception);
    const receptionSign = box(20, 3, 0.3, 0x000022, 0x4488ff, 1.0);
    receptionSign.position.set(0, 10, -46);
    g.add(receptionSign);

    // Coffee area
    const counter = box(16, 5, 6, 0x5C3317);
    counter.position.set(-48, 2.5, 35);
    g.add(counter);
    const coffeeLight = new THREE.PointLight(0xff8844, 15, 25);
    coffeeLight.position.set(-48, 10, 35);
    g.add(coffeeLight);

    // Plants
    for (const [px, pz] of [[-52, -52], [52, -52], [-52, 52], [52, 52]] as [number, number][]) {
        const pot = box(4, 5, 4, 0x6B4423);
        pot.position.set(px, 2.5, pz);
        g.add(pot);
        const foliage = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 6),
            new THREE.MeshStandardMaterial({ color: 0x2d7a2d, roughness: 1.0 }));
        foliage.position.set(px, 10, pz);
        g.add(foliage);
    }

    // Ceiling lights grid
    for (let x = -40; x <= 40; x += 20) {
        for (let z = -40; z <= 40; z += 20) {
            const panel = box(8, 0.3, 5, 0xffffff, 0xffffff, 1.5);
            panel.position.set(x, H - 0.5, z);
            g.add(panel);
        }
    }

    exitPortal(g);
    return g;
}

function llmLobby(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x08080f, 0x0d0d1a);
    ambientPt(g, 0x9900ff, 60);

    // Marble-like floor tiles
    for (let x = -55; x <= 55; x += 14) {
        for (let z = -55; z <= 55; z += 14) {
            const tile = box(13.5, 0.3, 13.5, (x + z) % 28 === 0 ? 0x1a1a2e : 0x111122);
            tile.position.set(x, 0.15, z);
            g.add(tile);
        }
    }

    // Grand reception desk
    const deskMain = box(45, 7, 14, 0x1e1e3a);
    deskMain.position.set(0, 3.5, -15);
    g.add(deskMain);
    const deskTop = box(47, 0.5, 16, 0x2a2a5a);
    deskTop.position.set(0, 7.3, -15);
    g.add(deskTop);

    // Back wall logo
    const logo = box(35, 14, 0.5, 0x000000, 0xff00ff, 2.5);
    logo.position.set(0, 22, -58);
    g.add(logo);
    const logoGlow = new THREE.PointLight(0xff00ff, 25, 50);
    logoGlow.position.set(0, 22, -50);
    g.add(logoGlow);

    // Marble columns
    for (const [cx, cz] of [[-42, -35], [42, -35], [-42, 30], [42, 30]] as [number, number][]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.5, H, 12),
            new THREE.MeshStandardMaterial({ color: 0x1a1a2e, metalness: 0.7, roughness: 0.3 }));
        col.position.set(cx, H / 2, cz);
        g.add(col);
        const colGlow = new THREE.PointLight(0x7700ff, 15, 30);
        colGlow.position.set(cx, 6, cz);
        g.add(colGlow);
    }

    // Center AI display
    const pedestal = box(10, 2.5, 10, 0x1e1e3a);
    pedestal.position.set(0, 1.25, 25);
    g.add(pedestal);
    const aiSculpture = new THREE.Mesh(new THREE.IcosahedronGeometry(6, 1),
        new THREE.MeshStandardMaterial({ color: 0xff00ff, emissive: 0xff00ff, emissiveIntensity: 1.3, transparent: true, opacity: 0.65, wireframe: false }));
    aiSculpture.position.set(0, 12, 25);
    g.add(aiSculpture);
    const aiCore = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.0 }));
    aiCore.position.set(0, 12, 25);
    g.add(aiCore);
    const aiLight = new THREE.PointLight(0xff00ff, 40, 60);
    aiLight.position.set(0, 14, 25);
    g.add(aiLight);

    // Elevator doors
    for (const ex of [-28, 28] as number[]) {
        const door = box(12, 26, 0.6, 0x222244, 0x5500ff, 0.6);
        door.position.set(ex, 13, 57);
        g.add(door);
        const doorLine = box(1, 26, 0.7, 0x4400ff, 0x8800ff, 1.0);
        doorLine.position.set(ex, 13, 57.1);
        g.add(doorLine);
    }

    exitPortal(g);
    return g;
}

function villa(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0xeeeedd, 0xfaf8f0);
    ambientPt(g, 0xffddaa, 70);

    // Luxury couch
    const couchSeat = box(34, 6, 12, 0x7a5530);
    couchSeat.position.set(0, 3, -5);
    g.add(couchSeat);
    const couchBack = box(34, 10, 3.5, 0x7a5530);
    couchBack.position.set(0, 9, -10.5);
    g.add(couchBack);
    for (const cx of [-17, 17] as number[]) {
        const arm = box(3.5, 9, 12, 0x6b4928);
        arm.position.set(cx, 4.5, -5);
        g.add(arm);
    }

    // Coffee table (glass top)
    const tableBase = box(18, 1.5, 10, 0x3a2a1a);
    tableBase.position.set(0, 0.75, 8);
    g.add(tableBase);
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 10),
        new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: 0.3, roughness: 0, metalness: 1.0 }));
    tableTop.position.set(0, 2.4, 8);
    g.add(tableTop);

    // Art panels
    const artColors = [0xe74c3c, 0x3498db, 0x2ecc71];
    for (let i = 0; i < 3; i++) {
        const art = box(14, 12, 0.4, 0x111111, artColors[i], 0.8);
        art.position.set(-28 + i * 28, 18, -57);
        g.add(art);
        const artLight = new THREE.SpotLight(0xffffff, 20, 35, Math.PI / 10);
        artLight.position.set(-28 + i * 28, H - 2, -45);
        artLight.target.position.set(-28 + i * 28, 12, -57);
        g.add(artLight);
        g.add(artLight.target);
    }

    // Floor-to-ceiling windows
    for (let x = -50; x <= 50; x += 22) {
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(20, H - 8),
            new THREE.MeshStandardMaterial({ color: 0xaaddff, transparent: true, opacity: 0.18, roughness: 0, metalness: 1.0 }));
        glass.position.set(x, H / 2, 57);
        g.add(glass);
    }

    // Kitchen
    const kitchen = box(32, 6, 9, 0xcccccc);
    kitchen.position.set(-40, 3, 42);
    g.add(kitchen);
    const kitchenLight = new THREE.PointLight(0xfff0cc, 20, 30);
    kitchenLight.position.set(-40, 12, 42);
    g.add(kitchenLight);

    // Indoor pool
    const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(22, 16),
        new THREE.MeshStandardMaterial({ color: 0x006994, transparent: true, opacity: 0.85, roughness: 0, metalness: 0.4 }));
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.set(38, 0.3, 42);
    g.add(poolWater);
    const poolEdge = box(24, 1, 18, 0xddddcc);
    poolEdge.position.set(38, 0.5, 42);
    g.add(poolEdge);
    const poolLight = new THREE.PointLight(0x0099ff, 15, 30);
    poolLight.position.set(38, 2, 42);
    g.add(poolLight);

    exitPortal(g);
    return g;
}

function factory(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x252525, 0x1e1e1e);
    ambientPt(g, 0xffcc00, 55);

    // Machinery rows
    for (let z = -40; z <= 30; z += 22) {
        const machL = box(22, 16, 16, 0x2e2e2e);
        machL.position.set(-22, 8, z);
        g.add(machL);
        const machR = box(22, 16, 16, 0x2e2e2e);
        machR.position.set(27, 8, z);
        g.add(machR);

        // Conveyor belt
        const belt = box(22, 2.5, 5, 0x0a0a0a);
        belt.position.set(2.5, 7, z);
        g.add(belt);
        const beltStripe = box(22, 0.1, 1, 0xffcc00, 0xffcc00, 0.4);
        beltStripe.position.set(2.5, 8.2, z - 2.5);
        g.add(beltStripe);

        // Pipes on machines
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0x444444 }));
        pipe.position.set(-10, 20, z);
        g.add(pipe);
    }

    // Overhead crane rail
    const rail = box(W - 12, 3, 3, 0x444444);
    rail.position.set(0, H - 5, 0);
    g.add(rail);
    const rail2 = box(3, 3, D - 12, 0x444444);
    rail2.position.set(-30, H - 5, 0);
    g.add(rail2);

    // Warning lights
    for (const [wx, wz] of [[-50, -50], [50, -50], [-50, 40], [50, 40]] as [number, number][]) {
        const tower = box(2.5, 14, 2.5, 0x1a1a1a);
        tower.position.set(wx, 7, wz);
        g.add(tower);
        const light = box(3, 3, 3, 0xff0000, 0xff2200, 2.0);
        light.position.set(wx, 15.5, wz);
        g.add(light);
        const pl = new THREE.PointLight(0xff2200, 12, 25);
        pl.position.set(wx, 15, wz);
        g.add(pl);
    }

    // Floor markings
    for (let x = -50; x <= 50; x += 16) {
        const mark = box(1.2, 0.12, D - 20, 0xffcc00);
        mark.position.set(x, 0.06, 0);
        g.add(mark);
    }

    exitPortal(g);
    return g;
}

function agentHub(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x020208, 0x050510);
    ambientPt(g, 0x00ff88, 60);

    // Circular console ring
    const NUM = 8;
    for (let i = 0; i < NUM; i++) {
        const angle = (i / NUM) * Math.PI * 2;
        const r = 38;
        const console_ = box(9, 6, 6, 0x0a0a1e);
        console_.position.set(Math.cos(angle) * r, 3, Math.sin(angle) * r);
        console_.rotation.y = -angle;
        g.add(console_);
        const screen = box(8, 5, 0.25, 0x000000, 0x00ff88, 1.8);
        screen.position.set(Math.cos(angle) * (r - 3.5), 5.5, Math.sin(angle) * (r - 3.5));
        screen.rotation.y = -angle;
        g.add(screen);
        const pl = new THREE.PointLight(0x00ff88, 8, 18);
        pl.position.set(Math.cos(angle) * (r - 4), 5, Math.sin(angle) * (r - 4));
        g.add(pl);
    }

    // Central AI core
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(9, 0),
        new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x00ff88, emissiveIntensity: 1.0, transparent: true, opacity: 0.75 }));
    core.position.set(0, 14, 0);
    g.add(core);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 0.6, 8, 48),
        new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x00ff88, emissiveIntensity: 1.0 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 14, 0);
    g.add(ring);
    const coreLight = new THREE.PointLight(0x00ff88, 50, 70);
    coreLight.position.set(0, 16, 0);
    g.add(coreLight);

    // Wall display screens
    for (let x = -50; x <= 50; x += 26) {
        const wall = box(22, 16, 0.4, 0x000000, 0x0099ff, 0.9);
        wall.position.set(x, 20, -57);
        g.add(wall);
    }

    // Data flow lines on floor
    for (let i = 0; i < NUM; i++) {
        const angle = (i / NUM) * Math.PI * 2;
        const line = box(1, 0.1, 38, 0x00ff88, 0x00ff88, 0.3);
        line.position.set(0, 0.06, 0);
        line.rotation.y = angle;
        g.add(line);
    }

    exitPortal(g);
    return g;
}

function nexus(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x000000, 0x000000);
    ambientPt(g, 0x8800ff, 35);

    // Energy pillars
    for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const r = 42;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, H - 4, 6),
            new THREE.MeshStandardMaterial({ color: 0x110022, emissive: 0x8800ff, emissiveIntensity: 1.8 }));
        pillar.position.set(Math.cos(angle) * r, H / 2, Math.sin(angle) * r);
        g.add(pillar);
        const pl = new THREE.PointLight(0x8800ff, 30, 45);
        pl.position.set(Math.cos(angle) * r, 12, Math.sin(angle) * r);
        g.add(pl);
    }

    // Singularity core
    const shell2 = new THREE.Mesh(new THREE.IcosahedronGeometry(11, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5, transparent: true, opacity: 0.85, wireframe: true }));
    shell2.position.set(0, 22, 0);
    g.add(shell2);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff00ff, emissiveIntensity: 3.5 }));
    inner.position.set(0, 22, 0);
    g.add(inner);
    const coreLight = new THREE.PointLight(0xff00ff, 60, 80);
    coreLight.position.set(0, 22, 0);
    g.add(coreLight);

    // Orbital rings
    for (const [rx, rz] of [[0, 0], [Math.PI / 3, 0], [-Math.PI / 3, Math.PI / 6]] as [number, number][]) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(20, 0.5, 8, 48),
            new THREE.MeshStandardMaterial({ color: 0x8800ff, emissive: 0x8800ff, emissiveIntensity: 1.2 }));
        torus.rotation.x = rx;
        torus.rotation.z = rz;
        torus.position.set(0, 22, 0);
        g.add(torus);
    }

    // Starfield
    const starGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(600);
    for (let i = 0; i < 600; i += 3) {
        pos[i]     = (Math.random() - 0.5) * W * 0.88;
        pos[i + 1] = Math.random() * H;
        pos[i + 2] = (Math.random() - 0.5) * D * 0.88;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.6 })));

    exitPortal(g);
    return g;
}

function gunStore(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0x1a0f08, 0x120a05);
    ambientPt(g, 0xff3300, 50);

    // Display cases
    for (let x = -42; x <= 42; x += 21) {
        const caseBody = box(17, 6, 9, 0x111111);
        caseBody.position.set(x, 3, -35);
        g.add(caseBody);
        const glassTop = new THREE.Mesh(new THREE.BoxGeometry(17, 6, 9),
            new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: 0.12, roughness: 0, metalness: 1.0 }));
        glassTop.position.set(x, 3, -35);
        g.add(glassTop);
        // Weapons inside
        for (let w = 0; w < 3; w++) {
            const weapon = box(11, 1.2, 2.5, 0x222222, 0xff2200, 0.25);
            weapon.position.set(x, 4.5 + w * 1.5, -35);
            weapon.rotation.y = 0.3 + w * 0.2;
            g.add(weapon);
        }
        const caseLight = new THREE.PointLight(0xff6600, 8, 18);
        caseLight.position.set(x, 8, -35);
        g.add(caseLight);
    }

    // Wall weapon racks
    for (let y = 6; y <= 28; y += 8) {
        for (let x = -52; x <= 52; x += 14) {
            const rack = box(11, 2, 3.5, 0x2a2a2a);
            rack.position.set(x, y, -56);
            g.add(rack);
            const gun = box(9, 1, 1.5, 0x1a1a1a, 0xff2200, 0.15);
            gun.position.set(x, y + 1.5, -55.5);
            g.add(gun);
        }
    }

    // Counter
    const counter = box(44, 7, 11, 0x2e1a0a);
    counter.position.set(0, 3.5, 22);
    g.add(counter);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(44, 0.4, 11),
        new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.8, roughness: 0.2 }));
    counterTop.position.set(0, 7.2, 22);
    g.add(counterTop);

    // Danger lights
    const dangerLight = new THREE.PointLight(0xff1100, 25, 60);
    dangerLight.position.set(0, H - 6, 0);
    g.add(dangerLight);
    const redStrip = box(W - 15, 0.3, 1, 0xff0000, 0xff0000, 1.0);
    redStrip.position.set(0, H - 1, 0);
    g.add(redStrip);

    exitPortal(g);
    return g;
}

function landmark(): THREE.Group {
    const g = new THREE.Group();
    shell(g, 0xf2e8d0, 0xfaf5e8);
    ambientPt(g, 0xfff5cc, 90);

    // Grand pillars
    for (const [px, pz] of [[-42, -32], [42, -32], [-42, 28], [42, 28]] as [number, number][]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.5, H - 2, 10),
            new THREE.MeshStandardMaterial({ color: 0xe0d4b0, roughness: 0.6 }));
        pillar.position.set(px, H / 2, pz);
        g.add(pillar);
    }

    // Exhibits
    const exhibitDefs = [
        { pos: [-32, 0, 8] as [number, number, number], color: 0x0066cc, label: 'DATA' },
        { pos: [0, 0, 8] as [number, number, number], color: 0xcc8800, label: 'COMPUTE' },
        { pos: [32, 0, 8] as [number, number, number], color: 0x00aa44, label: 'RESEARCH' },
    ];
    for (const e of exhibitDefs) {
        const ped = box(7, 4, 7, 0xccbb99);
        ped.position.set(...e.pos);
        g.add(ped);
        const artifact = new THREE.Mesh(new THREE.TorusKnotGeometry(3.5, 0.9, 64, 8, 2, 3),
            new THREE.MeshStandardMaterial({ color: e.color, emissive: e.color, emissiveIntensity: 0.5, metalness: 0.8, roughness: 0.2 }));
        artifact.position.set(e.pos[0], e.pos[1] + 10, e.pos[2]);
        g.add(artifact);
        const spot = new THREE.SpotLight(0xffffff, 28, 40, Math.PI / 9, 0.5);
        spot.position.set(e.pos[0], H - 2, e.pos[2]);
        spot.target.position.set(e.pos[0], e.pos[1] + 10, e.pos[2]);
        g.add(spot);
        g.add(spot.target);
        const artLight = new THREE.PointLight(e.color, 12, 28);
        artLight.position.set(e.pos[0], e.pos[1] + 12, e.pos[2]);
        g.add(artLight);
    }

    // Info panel on back wall
    const infoPanel = box(28, 14, 0.5, 0xffffff);
    infoPanel.position.set(0, 18, -57);
    g.add(infoPanel);

    exitPortal(g);
    return g;
}

// ── Public API ───────────────────────────────────────────────────────

export class InteriorBuilder {
    static build(type: BuildingType | null): THREE.Group {
        switch (type) {
            case BuildingType.DataCenter:        return dataCenter();
            case BuildingType.GPUCluster:        return gpuCluster();
            case BuildingType.ResearchLab:       return researchLab();
            case BuildingType.SmallModel:
            case BuildingType.MediumModel:       return office();
            case BuildingType.LLMTower:          return llmLobby();
            case BuildingType.VLMVilla:          return villa();
            case BuildingType.InferenceFactory:  return factory();
            case BuildingType.AgentHub:          return agentHub();
            case BuildingType.SingularityNexus:  return nexus();
            case BuildingType.GunStore:          return gunStore();
            case BuildingType.Landmark:          return landmark();
            default:                             return office();  // fallback
        }
    }
}
