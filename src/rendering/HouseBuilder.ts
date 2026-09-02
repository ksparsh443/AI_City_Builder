import * as THREE from 'three';
import type { ColliderBox } from '../world/BuildingInterior';

/**
 * The player's own house: a two-storey home with an attached garage, a driveway
 * out to the street, a fenced lawn and a porch.
 *
 * The old "home base" was a floating glass platform with no walls, which is why
 * nothing about the start of the game read as somewhere you live. This is a
 * building you walk up to, park outside of, and go into.
 */

export interface HouseResult {
    group: THREE.Group;
    /** Solid walls, so you cannot stroll through the house. */
    colliders: ColliderBox[];
    /** Standing spot outside the front door — where the game starts you. */
    doorstep: THREE.Vector3;
    /** Marker position for the front door. */
    doorMarker: THREE.Vector3;
    /** Marker position in front of the garage shutter. */
    garageMarker: THREE.Vector3;
    /** Where the player car sits on the driveway. */
    carSpot: THREE.Vector3;
}

// Footprint, in local space. +Z is the street side.
const H_W = 15;      // house half-width
const H_D = 12;      // house half-depth
const H_H = 22;      // wall height (two storeys)
const G_W = 8;       // garage half-width
const G_D = 10;      // garage half-depth
const G_H = 11;      // garage height
const DOOR_HALF = 3.5;
const DOOR_X = 6;

export class HouseBuilder {
    static build(origin: THREE.Vector3): HouseResult {
        const g = new THREE.Group();
        g.position.copy(origin);

        const stucco = new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 0.85, metalness: 0.02 });
        const trim = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.7, metalness: 0.02 });
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x6d3b2c, roughness: 0.9, metalness: 0.0 });
        const glass = new THREE.MeshStandardMaterial({
            color: 0x9fc6e0, roughness: 0.08, metalness: 0.55,
            transparent: true, opacity: 0.55, emissive: 0x223344, emissiveIntensity: 0.35,
        });
        const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.6, metalness: 0.1 });
        const shutterMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.4, metalness: 0.7 });
        const concrete = new THREE.MeshStandardMaterial({ color: 0x8b8b8b, roughness: 0.9, metalness: 0.05 });
        const lawnMat = new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 1.0, metalness: 0.0 });
        const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.8, metalness: 0.0 });

        const colliders: ColliderBox[] = [];
        /** Add a wall and register a matching box collider in world space. */
        const solid = (geo: THREE.BoxGeometry, mat: THREE.Material,
                       x: number, y: number, z: number,
                       hx: number, hy: number, hz: number) => {
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(x, y, z);
            mesh.castShadow = true; mesh.receiveShadow = true;
            g.add(mesh);
            colliders.push({ pos: [origin.x + x, origin.y + y, origin.z + z], half: [hx, hy, hz] });
        };

        // ── Lawn plate + driveway ────────────────────────────────────────
        const lawn = new THREE.Mesh(new THREE.PlaneGeometry(78, 60), lawnMat);
        lawn.rotation.x = -Math.PI / 2; lawn.position.set(0, 0.12, 4);
        lawn.receiveShadow = true; g.add(lawn);

        const drive = new THREE.Mesh(new THREE.PlaneGeometry(20, 46), concrete);
        drive.rotation.x = -Math.PI / 2; drive.position.set(-19, 0.2, 22);
        drive.receiveShadow = true; g.add(drive);

        const path = new THREE.Mesh(new THREE.PlaneGeometry(6, 30), concrete);
        path.rotation.x = -Math.PI / 2; path.position.set(DOOR_X, 0.2, 26);
        path.receiveShadow = true; g.add(path);

        // ── House shell ──────────────────────────────────────────────────
        // Walls are separate boxes rather than one solid block, so the doorway
        // is a real hole and the colliders leave it open.
        const wallT = 0.6;
        solid(new THREE.BoxGeometry(H_W * 2, H_H, wallT * 2), stucco,
              0, H_H / 2, -H_D, H_W, H_H / 2, wallT);
        solid(new THREE.BoxGeometry(wallT * 2, H_H, H_D * 2), stucco,
              H_W, H_H / 2, 0, wallT, H_H / 2, H_D);
        solid(new THREE.BoxGeometry(wallT * 2, H_H, H_D * 2), stucco,
              -H_W, H_H / 2, 0, wallT, H_H / 2, H_D);

        // Front wall: two piers either side of the doorway, plus a lintel.
        const leftPierW = (H_W + DOOR_X - DOOR_HALF) / 2;
        solid(new THREE.BoxGeometry(leftPierW * 2, H_H, wallT * 2), stucco,
              -H_W + leftPierW, H_H / 2, H_D, leftPierW, H_H / 2, wallT);
        const rightPierW = (H_W - DOOR_X - DOOR_HALF) / 2;
        solid(new THREE.BoxGeometry(rightPierW * 2, H_H, wallT * 2), stucco,
              H_W - rightPierW, H_H / 2, H_D, rightPierW, H_H / 2, wallT);
        solid(new THREE.BoxGeometry(DOOR_HALF * 2, H_H - 10, wallT * 2), stucco,
              DOOR_X, 10 + (H_H - 10) / 2, H_D, DOOR_HALF, (H_H - 10) / 2, wallT);

        const door = new THREE.Mesh(new THREE.BoxGeometry(6, 9.5, 0.4), doorMat);
        door.position.set(DOOR_X, 4.75, H_D - 0.4); g.add(door);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), trim);
        knob.position.set(DOOR_X + 2.2, 5.0, H_D - 0.7); g.add(knob);

        // Storey band + windows
        const band = new THREE.Mesh(new THREE.BoxGeometry(H_W * 2 + 1, 0.8, H_D * 2 + 1), trim);
        band.position.y = 11; g.add(band);
        const winSpots: [number, number, number, number][] = [
            [-7, 5.5, H_D + 0.15, 0], [-7, 16, H_D + 0.15, 0], [6, 16, H_D + 0.15, 0],
            [H_W + 0.15, 5.5, 3, Math.PI / 2], [H_W + 0.15, 16, -3, Math.PI / 2],
            [-H_W - 0.15, 5.5, -3, Math.PI / 2], [-H_W - 0.15, 16, 3, Math.PI / 2],
            [-5, 16, -H_D - 0.15, 0], [6, 5.5, -H_D - 0.15, 0],
        ];
        winSpots.forEach(([x, y, z, ry]) => {
            const w = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 0.3), glass);
            w.position.set(x, y, z); w.rotation.y = ry; g.add(w);
        });

        // Hipped roof: a low four-sided pyramid reads as a roof from any angle.
        const roof = new THREE.Mesh(new THREE.ConeGeometry(H_W * 1.5, 9, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, H_H + 4.4, 0);
        roof.scale.set(1, 1, (H_D * 1.5) / (H_W * 1.5));
        roof.castShadow = true; g.add(roof);
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(3, 9, 3), roofMat);
        chimney.position.set(-8, H_H + 5, -5); chimney.castShadow = true; g.add(chimney);

        // Porch over the front door
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(16, 0.7, 7), trim);
        canopy.position.set(DOOR_X, 11.5, H_D + 3.5); canopy.castShadow = true; g.add(canopy);
        [DOOR_X - 6.5, DOOR_X + 6.5].forEach(x => {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 11.2, 8), trim);
            post.position.set(x, 5.6, H_D + 6.4); g.add(post);
        });
        const porchLight = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffcc66, emissiveIntensity: 2.2 }));
        porchLight.position.set(DOOR_X - 4.4, 9.6, H_D + 0.6); g.add(porchLight);
        const porchLamp = new THREE.PointLight(0xffd08a, 6, 44, 2);
        porchLamp.position.copy(porchLight.position);
        g.add(porchLamp);

        // ── Attached garage on the street side ───────────────────────────
        const GX = -H_W - G_W + 1;      // butts against the left wall
        const GZ = H_D - G_D + 2;
        solid(new THREE.BoxGeometry(wallT * 2, G_H, G_D * 2), stucco,
              GX - G_W, G_H / 2, GZ, wallT, G_H / 2, G_D);
        solid(new THREE.BoxGeometry(G_W * 2, G_H, wallT * 2), stucco,
              GX, G_H / 2, GZ - G_D, G_W, G_H / 2, wallT);
        const gRoof = new THREE.Mesh(new THREE.BoxGeometry(G_W * 2 + 2, 0.8, G_D * 2 + 2), roofMat);
        gRoof.position.set(GX, G_H, GZ); gRoof.castShadow = true; g.add(gRoof);

        const shutter = new THREE.Mesh(new THREE.BoxGeometry(G_W * 2 - 1, G_H - 1.5, 0.4), shutterMat);
        shutter.position.set(GX, (G_H - 1.5) / 2, GZ + G_D);
        shutter.castShadow = true; g.add(shutter);
        for (let i = 1; i < 6; i++) {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(G_W * 2 - 1, 0.18, 0.16), trim);
            rib.position.set(GX, i * (G_H - 1.5) / 6, GZ + G_D + 0.3); g.add(rib);
        }

        // ── Fence and mailbox along the street edge ──────────────────────
        for (let x = -38; x <= 38; x += 3.2) {
            if (x > -30 && x < -8) continue;                 // driveway gap
            if (x > DOOR_X - 4 && x < DOOR_X + 5) continue;  // front path gap
            const picket = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.4, 0.4), fenceMat);
            picket.position.set(x, 2.2, 34); g.add(picket);
        }
        const postM = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 6, 8), fenceMat);
        postM.position.set(13, 3, 33); g.add(postM);
        const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 1.4), doorMat);
        box.position.set(13, 6.4, 33); g.add(box);

        return {
            group: g,
            colliders,
            doorstep: new THREE.Vector3(origin.x + DOOR_X, origin.y, origin.z + H_D + 14),
            doorMarker: new THREE.Vector3(origin.x + DOOR_X, origin.y, origin.z + H_D + 8),
            garageMarker: new THREE.Vector3(origin.x + GX, origin.y, origin.z + GZ + G_D + 6),
            carSpot: new THREE.Vector3(origin.x + GX, origin.y, origin.z + GZ + G_D + 18),
        };
    }
}
