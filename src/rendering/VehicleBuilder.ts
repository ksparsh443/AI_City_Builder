import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export class VehicleBuilder {
    static createRealisticCar(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        
        // Body (Lower part)
        const body = new THREE.BoxGeometry(1.8, 0.6, 4);
        body.translate(0, 0.6, 0);
        geometries.push(body);
        
        // Cabin (Upper part)
        const cabin = new THREE.BoxGeometry(1.6, 0.6, 2.2);
        cabin.translate(0, 1.2, -0.2);
        geometries.push(cabin);
        
        // Wheels
        const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.4, 16);
        wheelGeo.rotateZ(Math.PI / 2);
        
        const w1 = wheelGeo.clone(); w1.translate(0.8, 0.4, 1.2); geometries.push(w1);
        const w2 = wheelGeo.clone(); w2.translate(-0.8, 0.4, 1.2); geometries.push(w2);
        const w3 = wheelGeo.clone(); w3.translate(0.8, 0.4, -1.2); geometries.push(w3);
        const w4 = wheelGeo.clone(); w4.translate(-0.8, 0.4, -1.2); geometries.push(w4);
        
        // Headlights (Neon Cyan for cyber look)
        const lightGeo = new THREE.BoxGeometry(0.4, 0.2, 0.1);
        const l1 = lightGeo.clone(); l1.translate(0.5, 0.75, 2.0); geometries.push(l1);
        const l2 = lightGeo.clone(); l2.translate(-0.5, 0.75, 2.0); geometries.push(l2);

        // Spoiler (for that GTA sports car vibe)
        const spoiler = new THREE.BoxGeometry(1.8, 0.1, 0.4);
        spoiler.translate(0, 1.3, -1.8);
        geometries.push(spoiler);
        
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

    static createBike(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        // Frame
        const frame = new THREE.BoxGeometry(0.2, 0.8, 2);
        frame.translate(0, 0.6, 0); geometries.push(frame);
        // Wheels
        const wheel = new THREE.CylinderGeometry(0.4, 0.4, 0.2, 8);
        wheel.rotateZ(Math.PI/2);
        const w1 = wheel.clone(); w1.translate(0, 0.4, 0.8); geometries.push(w1);
        const w2 = wheel.clone(); w2.translate(0, 0.4, -0.8); geometries.push(w2);
        // Handlebars
        const bars = new THREE.BoxGeometry(1.2, 0.1, 0.1);
        bars.translate(0, 1.2, 0.6); geometries.push(bars);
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