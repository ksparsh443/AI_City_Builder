import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export class CitizenBuilder {
    static createMaleCitizen(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        // Torso (Stronger build)
        const torsoU = new THREE.BoxGeometry(0.6, 0.45, 0.3);
        torsoU.translate(0, 1.2, 0);
        geometries.push(torsoU);
        const torsoL = new THREE.BoxGeometry(0.5, 0.3, 0.25);
        torsoL.translate(0, 0.85, 0);
        geometries.push(torsoL);
        // Head
        const head = new THREE.BoxGeometry(0.3, 0.35, 0.3);
        head.translate(0, 1.65, 0);
        geometries.push(head);
        // Legs
        const legGeo = new THREE.BoxGeometry(0.2, 0.8, 0.2);
        const l1 = legGeo.clone(); l1.translate(0.15, 0.4, 0); geometries.push(l1);
        const l2 = legGeo.clone(); l2.translate(-0.15, 0.4, 0); geometries.push(l2);
        // Arms
        const armGeo = new THREE.BoxGeometry(0.18, 0.7, 0.18);
        const a1 = armGeo.clone(); a1.translate(0.45, 1.2, 0); geometries.push(a1);
        const a2 = armGeo.clone(); a2.translate(-0.45, 1.2, 0); geometries.push(a2);
        return mergeGeometries(geometries) || new THREE.BoxGeometry(1, 1, 1);
        }

        static createFemaleCitizen(): THREE.BufferGeometry {
        const geometries: THREE.BufferGeometry[] = [];
        // Torso (Slightly more slender)
        const torsoU = new THREE.BoxGeometry(0.45, 0.4, 0.25);
        torsoU.translate(0, 1.15, 0);
        geometries.push(torsoU);
        const torsoL = new THREE.BoxGeometry(0.4, 0.35, 0.22);
        torsoL.translate(0, 0.8, 0);
        geometries.push(torsoL);
        // Head
        const head = new THREE.BoxGeometry(0.28, 0.3, 0.28);
        head.translate(0, 1.55, 0);
        geometries.push(head);
        // Legs
        const legGeo = new THREE.BoxGeometry(0.16, 0.75, 0.16);
        const l1 = legGeo.clone(); l1.translate(0.12, 0.37, 0); geometries.push(l1);
        const l2 = legGeo.clone(); l2.translate(-0.12, 0.37, 0); geometries.push(l2);
        // Arms
        const armGeo = new THREE.BoxGeometry(0.14, 0.65, 0.14);
        const a1 = armGeo.clone(); a1.translate(0.35, 1.1, 0); geometries.push(a1);
        const a2 = armGeo.clone(); a2.translate(-0.35, 1.1, 0); geometries.push(a2);
        return mergeGeometries(geometries) || new THREE.BoxGeometry(1, 1, 1);
        }

    static createCitizen(): THREE.BufferGeometry {
        return this.createMaleCitizen(); // Keep for backward compatibility
    }
}
