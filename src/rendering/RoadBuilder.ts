import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function mergeSafe(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const ni = geos.map(g => (g.index ? g.toNonIndexed() : g));
    return mergeGeometries(ni) ?? new THREE.PlaneGeometry(1, 1);
}

// Builds a GTA-style street network aligned to the 125-unit city block grid:
// asphalt carriageways, painted lane lines, kerbed sidewalks, and zebra crossings.
export class RoadBuilder {
    static readonly GRID = 125;
    static readonly ROAD_HALF = 15;   // carriageway half-width (road = 30 wide)
    static readonly WALK = 9;         // sidewalk width

    static createRoadNetwork(range = 1750): THREE.Group {
        const group = new THREE.Group();
        const G = this.GRID, RH = this.ROAD_HALF, W = this.WALK;
        const span = range + G;

        const asphalt: THREE.BufferGeometry[] = [];
        const sidewalk: THREE.BufferGeometry[] = [];
        const yellow: THREE.BufferGeometry[] = [];
        const white: THREE.BufferGeometry[] = [];
        const zebra: THREE.BufferGeometry[] = [];

        const flat = (g: THREE.PlaneGeometry) => { g.rotateX(-Math.PI / 2); return g as THREE.BufferGeometry; };

        const lines: number[] = [];
        for (let v = -range; v <= range; v += G) lines.push(v);

        for (const c of lines) {
            // Vertical road (runs along Z at x=c)
            asphalt.push(flat(new THREE.PlaneGeometry(RH * 2, span * 2)).translate(c, 0.06, 0));
            sidewalk.push(flat(new THREE.PlaneGeometry(W, span * 2)).translate(c + RH + W / 2, 0.09, 0));
            sidewalk.push(flat(new THREE.PlaneGeometry(W, span * 2)).translate(c - RH - W / 2, 0.09, 0));
            for (let z = -range; z < range; z += 16) {
                yellow.push(flat(new THREE.PlaneGeometry(0.6, 8)).translate(c, 0.12, z + 4));
            }
            white.push(flat(new THREE.PlaneGeometry(0.4, span * 2)).translate(c + RH - 1, 0.11, 0));
            white.push(flat(new THREE.PlaneGeometry(0.4, span * 2)).translate(c - RH + 1, 0.11, 0));

            // Horizontal road (runs along X at z=c)
            asphalt.push(flat(new THREE.PlaneGeometry(span * 2, RH * 2)).translate(0, 0.05, c));
            sidewalk.push(flat(new THREE.PlaneGeometry(span * 2, W)).translate(0, 0.08, c + RH + W / 2));
            sidewalk.push(flat(new THREE.PlaneGeometry(span * 2, W)).translate(0, 0.08, c - RH - W / 2));
            for (let x = -range; x < range; x += 16) {
                yellow.push(flat(new THREE.PlaneGeometry(8, 0.6)).translate(x + 4, 0.12, c));
            }
            white.push(flat(new THREE.PlaneGeometry(span * 2, 0.4)).translate(0, 0.11, c + RH - 1));
            white.push(flat(new THREE.PlaneGeometry(span * 2, 0.4)).translate(0, 0.11, c - RH + 1));
        }

        // Zebra crossings at the inner intersections (every 2nd grid line)
        const zr = Math.min(range, 875);
        for (let gx = -zr; gx <= zr; gx += G * 2) {
            for (let gz = -zr; gz <= zr; gz += G * 2) {
                for (let s = -RH + 3; s < RH - 2; s += 4) {
                    zebra.push(flat(new THREE.PlaneGeometry(3, 2)).translate(gx + s + 1, 0.13, gz + RH + 2.5));
                    zebra.push(flat(new THREE.PlaneGeometry(3, 2)).translate(gx + s + 1, 0.13, gz - RH - 2.5));
                    zebra.push(flat(new THREE.PlaneGeometry(2, 3)).translate(gx + RH + 2.5, 0.13, gz + s + 1));
                    zebra.push(flat(new THREE.PlaneGeometry(2, 3)).translate(gx - RH - 2.5, 0.13, gz + s + 1));
                }
            }
        }

        const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.85, metalness: 0.1 });
        const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x4a4d55, roughness: 0.95, metalness: 0.0 });
        const yellowMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xbb8800, emissiveIntensity: 0.25, roughness: 0.6 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0x444444, emissiveIntensity: 0.15, roughness: 0.6 });

        const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, receive = false) => {
            if (!geos.length) return;
            const mesh = new THREE.Mesh(mergeSafe(geos), mat);
            mesh.receiveShadow = receive;
            group.add(mesh);
        };
        add(asphalt, asphaltMat, true);
        add(sidewalk, sidewalkMat, true);
        add(yellow, yellowMat);
        add(white, whiteMat);
        add(zebra, whiteMat);
        return group;
    }

    // Street furniture geometries.
    static createBench(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const seat = new THREE.BoxGeometry(4, 0.3, 1.4); seat.translate(0, 1.4, 0); g.push(seat);
        const back = new THREE.BoxGeometry(4, 1.2, 0.25); back.translate(0, 2.0, -0.6); g.push(back);
        [-1.7, 1.7].forEach(x => { const leg = new THREE.BoxGeometry(0.3, 1.4, 1.2); leg.translate(x, 0.7, 0); g.push(leg); });
        return mergeSafe(g);
    }

    static createHydrant(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const body = new THREE.CylinderGeometry(0.45, 0.55, 2.0, 10); body.translate(0, 1.0, 0); g.push(body);
        const cap = new THREE.SphereGeometry(0.45, 10, 8); cap.translate(0, 2.0, 0); g.push(cap);
        [[0.55, 0], [-0.55, 0]].forEach(([x, z]) => { const n = new THREE.CylinderGeometry(0.18, 0.18, 0.4, 8); n.rotateZ(Math.PI / 2); n.translate(x, 1.2, z); g.push(n); });
        return mergeSafe(g);
    }

    static createTrafficLightPole(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const pole = new THREE.CylinderGeometry(0.25, 0.3, 9, 8); pole.translate(0, 4.5, 0); g.push(pole);
        const arm = new THREE.BoxGeometry(0.25, 0.25, 4); arm.translate(0, 8.6, 2); g.push(arm);
        const head = new THREE.BoxGeometry(0.7, 2.0, 0.7); head.translate(0, 8.0, 4); g.push(head);
        return mergeSafe(g);
    }

    static createBusStop(): THREE.BufferGeometry {
        const g: THREE.BufferGeometry[] = [];
        const roof = new THREE.BoxGeometry(7, 0.3, 3); roof.translate(0, 4.2, 0); g.push(roof);
        [-3.2, 3.2].forEach(x => { const p = new THREE.BoxGeometry(0.25, 4.2, 0.25); p.translate(x, 2.1, -1.3); g.push(p); });
        const bench = new THREE.BoxGeometry(6, 0.25, 1); bench.translate(0, 1.2, -1.0); g.push(bench);
        const panel = new THREE.BoxGeometry(0.2, 3.4, 3); panel.translate(3.3, 2.0, 0); g.push(panel);
        return mergeSafe(g);
    }
}
