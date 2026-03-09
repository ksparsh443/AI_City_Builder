import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export class BuildingBuilder {
    static createSmallModel(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Main Body
        const body = new THREE.BoxGeometry(10, 20, 10);
        body.translate(0, 10, 0);
        geometries.push(body);

        // Exterior Frame (Vertical Ribs)
        const frame1 = new THREE.BoxGeometry(11, 20, 2);
        frame1.translate(0, 10, 0);
        geometries.push(frame1);
        const frame2 = new THREE.BoxGeometry(2, 20, 11);
        frame2.translate(0, 10, 0);
        geometries.push(frame2);

        // Antenna
        const antenna = new THREE.CylinderGeometry(0.1, 0.1, 8);
        antenna.translate(3, 24, 3);
        geometries.push(antenna);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createLLMTower(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Main Tower
        const core = new THREE.CylinderGeometry(5, 10, 80, 8);
        core.translate(0, 40, 0);
        geometries.push(core);

        // Rotating Rings (Static in geometry, but adds complexity)
        const ring1 = new THREE.TorusGeometry(12, 0.5, 8, 32);
        ring1.rotateX(Math.PI / 2);
        ring1.translate(0, 60, 0);
        geometries.push(ring1);

        const ring2 = new THREE.TorusGeometry(10, 0.5, 8, 32);
        ring2.rotateX(Math.PI / 2);
        ring2.translate(0, 75, 0);
        geometries.push(ring2);

        // Top Spire
        const spire = new THREE.CylinderGeometry(0.2, 2, 15, 8);
        spire.translate(0, 87.5, 0);
        geometries.push(spire);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createVLMVilla(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Layered Terraces
        const base = new THREE.BoxGeometry(15, 4, 15);
        base.translate(0, 2, 0);
        geometries.push(base);

        const mid = new THREE.BoxGeometry(12, 4, 12);
        mid.translate(0, 6, 0);
        geometries.push(mid);

        const top = new THREE.BoxGeometry(8, 4, 8);
        top.translate(0, 10, 0);
        geometries.push(top);

        // Side Glass Extension
        const side = new THREE.BoxGeometry(4, 8, 10);
        side.translate(8, 4, 0);
        geometries.push(side);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createLandmark(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Complex Neural Knot
        const knot = new THREE.TorusKnotGeometry(10, 3, 100, 16);
        knot.translate(0, 25, 0);
        geometries.push(knot);

        // Base Pedestal
        const base = new THREE.CylinderGeometry(15, 20, 10, 6);
        base.translate(0, 5, 0);
        geometries.push(base);

        // Floating Satellite Array
        for(let i=0; i<4; i++) {
            const dish = new THREE.SphereGeometry(3, 8, 8, 0, Math.PI * 2, 0, Math.PI / 2);
            const angle = (i / 4) * Math.PI * 2;
            dish.rotateX(-Math.PI/4);
            dish.translate(Math.cos(angle) * 20, 40, Math.sin(angle) * 20);
            geometries.push(dish);
        }

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createSingularityNexus(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Octahedron Core
        const core = new THREE.OctahedronGeometry(20);
        core.translate(0, 25, 0);
        geometries.push(core);

        // Containment Field (Outer Wireframe-like panels)
        const outer = new THREE.IcosahedronGeometry(25, 0);
        outer.translate(0, 25, 0);
        geometries.push(outer);

        // Ground Support
        const support = new THREE.BoxGeometry(10, 15, 10);
        support.translate(0, 7.5, 0);
        geometries.push(support);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createGPUCluster(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Main block
        const body = new THREE.BoxGeometry(12, 30, 12);
        body.translate(0, 15, 0);
        geometries.push(body);

        // Cooling Fins
        for(let i=0; i<10; i++) {
            const fin = new THREE.BoxGeometry(14, 0.5, 14);
            fin.translate(0, 5 + i*2.5, 0);
            geometries.push(fin);
        }

        // Top Exhaust
        const top = new THREE.CylinderGeometry(4, 4, 4, 12);
        top.translate(0, 32, 0);
        geometries.push(top);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createDataCenter(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        const body = new THREE.BoxGeometry(20, 15, 40);
        body.translate(0, 7.5, 0);
        geometries.push(body);

        // Power Cables (Large exterior conduits)
        const cable1 = new THREE.CylinderGeometry(1, 1, 40, 8);
        cable1.rotateX(Math.PI/2);
        cable1.translate(11, 2, 0);
        geometries.push(cable1);

        const cable2 = cable1.clone();
        cable2.translate(-22, 0, 0);
        geometries.push(cable2);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createResearchLab(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        const core = new THREE.CapsuleGeometry(8, 20, 4, 8);
        core.translate(0, 18, 0);
        geometries.push(core);

        // Observation Deck
        const deck = new THREE.CylinderGeometry(12, 8, 4, 16);
        deck.translate(0, 30, 0);
        geometries.push(deck);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createInferenceFactory(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        const base = new THREE.BoxGeometry(30, 10, 30);
        base.translate(0, 5, 0);
        geometries.push(base);

        // Smokestacks / Chimneys
        for(let i=0; i<3; i++) {
            const stack = new THREE.CylinderGeometry(2, 3, 20, 8);
            stack.translate(-10 + i*10, 20, 10);
            geometries.push(stack);
        }

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createAgentHub(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const sphere = new THREE.SphereGeometry(15, 12, 12);
        sphere.translate(0, 20, 0);
        geometries.push(sphere);
        const base = new THREE.CylinderGeometry(18, 18, 5, 16);
        base.translate(0, 2.5, 0);
        geometries.push(base);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createFence(width: number, depth: number): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const beamGeo = new THREE.BoxGeometry(1, 15, 1);
        
        // 4 Corner Pillars
        const p1 = beamGeo.clone(); p1.translate(width/2 - 1, 7.5, depth/2 - 1); geometries.push(p1);
        const p2 = beamGeo.clone(); p2.translate(-width/2 + 1, 7.5, depth/2 - 1); geometries.push(p2);
        const p3 = beamGeo.clone(); p3.translate(width/2 - 1, 7.5, -depth/2 + 1); geometries.push(p3);
        const p4 = beamGeo.clone(); p4.translate(-width/2 + 1, 7.5, -depth/2 + 1); geometries.push(p4);

        // Top Railing
        const railH = new THREE.BoxGeometry(width, 0.5, 0.5);
        const r1 = railH.clone(); r1.translate(0, 14, depth/2 - 1); geometries.push(r1);
        const r2 = railH.clone(); r2.translate(0, 14, -depth/2 + 1); geometries.push(r2);
        
        const railV = new THREE.BoxGeometry(0.5, 0.5, depth);
        const r3 = railV.clone(); r3.translate(width/2 - 1, 14, 0); geometries.push(r3);
        const r4 = railV.clone(); r4.translate(-width/2 + 1, 14, 0); geometries.push(r4);

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    // --- FURNITURE ---
    static createSofa(): THREE.Group {
        const group = new THREE.Group();
        const base = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 2), new THREE.MeshStandardMaterial({ color: 0x333333 }));
        base.position.y = 0.5; group.add(base);
        const back = new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x333333 }));
        back.position.set(0, 1.25, -0.75); group.add(back);
        return group;
    }

    static createBed(): THREE.Group {
        const group = new THREE.Group();
        const frame = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0x442211 }));
        frame.position.y = 0.25; group.add(frame);
        const mattress = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.6, 5.8), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
        mattress.position.y = 0.6; group.add(mattress);
        return group;
    }

    static createDesk(): THREE.Group {
        const group = new THREE.Group();
        const top = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 2), new THREE.MeshStandardMaterial({ color: 0x111111 }));
        top.position.y = 1.5; group.add(top);
        const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.5, 0.2), new THREE.MeshStandardMaterial({ color: 0x111111 }));
        l1.position.set(-1.8, 0.75, -0.8); group.add(l1);
        const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.5, 0.2), new THREE.MeshStandardMaterial({ color: 0x111111 }));
        l2.position.set(1.8, 0.75, -0.8); group.add(l2);
        return group;
    }

    static createPlant(): THREE.Group {
        const group = new THREE.Group();
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.4, 0.8), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        pot.position.y = 0.4; group.add(pot);
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.6, 4, 4), new THREE.MeshStandardMaterial({ color: 0x00ff00, emissive: 0x00ff00, emissiveIntensity: 0.5 }));
        leaf.position.y = 1.2; group.add(leaf);
        return group;
    }
}
