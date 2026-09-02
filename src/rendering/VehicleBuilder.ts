import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export class VehicleBuilder {
    // Low-slung GTA-style sports coupe — raked cabin, wheel arches, side skirts, spoiler.
    static createRealisticCar(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];

        // Lower chassis — long & low
        const chassis = new THREE.BoxGeometry(1.9, 0.45, 4.3);
        chassis.translate(0, 0.5, 0);
        geometries.push(chassis);

        // Nose wedge (lower front for sporty rake)
        const nose = new THREE.BoxGeometry(1.85, 0.3, 1.0);
        nose.translate(0, 0.42, 1.9);
        geometries.push(nose);

        // Mid body (shoulder line)
        const shoulder = new THREE.BoxGeometry(2.0, 0.4, 3.6);
        shoulder.translate(0, 0.85, -0.1);
        geometries.push(shoulder);

        // Raked cabin / greenhouse (trapezoid via 2 stacked boxes)
        const cabinLow = new THREE.BoxGeometry(1.7, 0.45, 2.0);
        cabinLow.translate(0, 1.18, -0.25);
        geometries.push(cabinLow);
        const cabinTop = new THREE.BoxGeometry(1.4, 0.35, 1.4);
        cabinTop.translate(0, 1.52, -0.35);
        geometries.push(cabinTop);

        // Wheel arches (flared fenders)
        const archGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.35, 16, 1, false, 0, Math.PI);
        archGeo.rotateZ(Math.PI / 2);
        [[0.92, 1.35], [-0.92, 1.35], [0.92, -1.35], [-0.92, -1.35]].forEach(([x, z]) => {
            const a = archGeo.clone(); a.translate(x, 0.62, z); geometries.push(a);
        });

        // Fat wheels
        const tireGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.42, 18);
        tireGeo.rotateZ(Math.PI / 2);
        [[0.92, 1.35], [-0.92, 1.35], [0.92, -1.35], [-0.92, -1.35]].forEach(([x, z]) => {
            const w = tireGeo.clone(); w.translate(x, 0.5, z); geometries.push(w);
        });

        // Side skirts
        [-1.0, 1.0].forEach(x => {
            const skirt = new THREE.BoxGeometry(0.12, 0.25, 3.2);
            skirt.translate(x, 0.42, 0); geometries.push(skirt);
        });

        // Headlights (slim)
        const lightGeo = new THREE.BoxGeometry(0.45, 0.14, 0.1);
        const l1 = lightGeo.clone(); l1.translate(0.55, 0.6, 2.38); geometries.push(l1);
        const l2 = lightGeo.clone(); l2.translate(-0.55, 0.6, 2.38); geometries.push(l2);

        // Tail strip + rear wing on stanchions
        const tail = new THREE.BoxGeometry(1.7, 0.12, 0.08);
        tail.translate(0, 0.85, -2.18); geometries.push(tail);
        const wing = new THREE.BoxGeometry(1.9, 0.08, 0.5);
        wing.translate(0, 1.18, -2.0); geometries.push(wing);
        [-0.7, 0.7].forEach(x => {
            const post = new THREE.BoxGeometry(0.1, 0.3, 0.1);
            post.translate(x, 1.0, -2.0); geometries.push(post);
        });

        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createPoliceCar(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const body = new THREE.BoxGeometry(1.3, 0.6, 2.7);
        body.translate(0, 0.45, 0);
        geometries.push(body);
        const siren = new THREE.BoxGeometry(0.8, 0.15, 0.2);
        siren.translate(0, 1.1, 0);
        geometries.push(siren);
        const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.2, 8);
        wheelGeo.rotateZ(Math.PI / 2);
        const wheelPositions = [{ x: 0.65, y: 0.28, z: 0.9 }, { x: -0.65, y: 0.28, z: 0.9 }, { x: 0.65, y: 0.28, z: -0.9 }, { x: -0.65, y: 0.28, z: -0.9 }];
        wheelPositions.forEach(pos => {
            const w = wheelGeo.clone(); w.translate(pos.x, pos.y, pos.z); geometries.push(w);
        });
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createPlane(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const fuse = new THREE.CylinderGeometry(1, 1, 15, 8);
        fuse.rotateX(Math.PI / 2);
        geometries.push(fuse);
        const wings = new THREE.BoxGeometry(12, 0.2, 3);
        wings.translate(0, 0, 2);
        geometries.push(wings);
        const tail = new THREE.BoxGeometry(4, 0.2, 2);
        tail.translate(0, 0, -6);
        geometries.push(tail);
        const verticalTail = new THREE.BoxGeometry(0.2, 3, 2);
        verticalTail.translate(0, 1.5, -6);
        geometries.push(verticalTail);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createTrafficLight(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const pole = new THREE.CylinderGeometry(0.2, 0.2, 8, 8);
        pole.translate(0, 4, 0);
        geometries.push(pole);
        const head = new THREE.BoxGeometry(0.8, 2, 0.8);
        head.translate(0, 7, 0);
        geometries.push(head);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createHelicopter(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const body = new THREE.SphereGeometry(1.5, 8, 8);
        body.scale(1, 0.8, 1.5);
        body.translate(0, 1, 0);
        geometries.push(body);
        const tail = new THREE.BoxGeometry(0.3, 0.3, 3);
        tail.translate(0, 1.2, -2);
        geometries.push(tail);
        const skid = new THREE.BoxGeometry(0.1, 0.1, 3);
        const s1 = skid.clone(); s1.translate(0.8, 0, 0); geometries.push(s1);
        const s2 = skid.clone(); s2.translate(-0.8, 0, 0); geometries.push(s2);
        const rotor = new THREE.BoxGeometry(6, 0.05, 0.2);
        rotor.translate(0, 2.5, 0);
        geometries.push(rotor);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createBird(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const body = new THREE.ConeGeometry(0.5, 2, 4);
        body.rotateX(-Math.PI/2);
        geometries.push(body);
        const wing = new THREE.BoxGeometry(4, 0.1, 1);
        wing.translate(0, 0, 0);
        geometries.push(wing);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    // Cyber sportbike — fuel tank, seat, raked fork, exhaust, fat tyres.
    static createBike(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        // Spine frame
        const frame = new THREE.BoxGeometry(0.18, 0.25, 1.6);
        frame.translate(0, 0.75, 0); geometries.push(frame);
        // Fuel tank (sculpted hump)
        const tank = new THREE.BoxGeometry(0.4, 0.32, 0.7);
        tank.translate(0, 0.92, 0.25); geometries.push(tank);
        // Seat + tail
        const seat = new THREE.BoxGeometry(0.34, 0.16, 0.8);
        seat.translate(0, 0.86, -0.4); geometries.push(seat);
        const tail = new THREE.BoxGeometry(0.26, 0.2, 0.4);
        tail.translate(0, 0.96, -0.78); geometries.push(tail);
        // Front fairing / nose
        const fairing = new THREE.BoxGeometry(0.38, 0.4, 0.4);
        fairing.translate(0, 0.85, 0.75); geometries.push(fairing);
        // Wheels (fat tyres)
        const wheel = new THREE.CylinderGeometry(0.46, 0.46, 0.26, 16);
        wheel.rotateZ(Math.PI/2);
        const w1 = wheel.clone(); w1.translate(0, 0.46, 0.95); geometries.push(w1);
        const w2 = wheel.clone(); w2.translate(0, 0.46, -0.95); geometries.push(w2);
        // Raked front fork
        const fork = new THREE.BoxGeometry(0.08, 0.7, 0.08);
        fork.rotateX(-0.35); fork.translate(0, 0.7, 0.85); geometries.push(fork);
        // Handlebars
        const bars = new THREE.BoxGeometry(0.7, 0.08, 0.08);
        bars.translate(0, 1.05, 0.7); geometries.push(bars);
        // Exhaust pipe
        const pipe = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8);
        pipe.rotateX(Math.PI/2); pipe.translate(0.22, 0.5, -0.5); geometries.push(pipe);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }

    static createCupid(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        const body = new THREE.BoxGeometry(0.6, 0.8, 0.4);
        body.translate(0, 1, 0); geometries.push(body);
        const head = new THREE.SphereGeometry(0.4, 8, 8);
        head.translate(0, 1.8, 0); geometries.push(head);
        const wing = new THREE.BoxGeometry(1.5, 0.1, 0.5);
        const w1 = wing.clone(); w1.translate(1, 1.2, -0.3); w1.rotateZ(Math.PI/6); geometries.push(w1);
        const w2 = wing.clone(); w2.translate(-1, 1.2, -0.3); w2.rotateZ(-Math.PI/6); geometries.push(w2);
        const bow = new THREE.CylinderGeometry(0.05, 0.05, 1, 8);
        bow.rotateZ(Math.PI/2); bow.translate(0, 1, 0.4); geometries.push(bow);
        return mergeGeometries(geometries.map(g => g.index ? g.toNonIndexed() : g)) || new THREE.BoxGeometry(1,1,1);
    }
}