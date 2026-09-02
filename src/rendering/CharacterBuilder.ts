import * as THREE from 'three';

/** Hero suit presets offered in character creation. Index 0 = plain architect. */
export interface SuitPreset {
    name: string;
    /** Secondary colour: gloves, boots, belt, emblem. */
    accent: number;
    cape: number;
    /** 0 = no cape, 1 = short cape, 2 = full-length hero cape. */
    capeStyle: number;
    mask: boolean;
}

export const SUIT_PRESETS: SuitPreset[] = [
    { name: 'Architect',     accent: 0x1b1f27, cape: 0x000000, capeStyle: 0, mask: false },
    { name: 'Crimson Volt',  accent: 0xffd329, cape: 0xd8143c, capeStyle: 2, mask: true },
    { name: 'Azure Signal',  accent: 0x00e5ff, cape: 0x1030a8, capeStyle: 2, mask: true },
    { name: 'Emerald Root',  accent: 0xa8ff9f, cape: 0x0f7a44, capeStyle: 1, mask: true },
    { name: 'Violet Vector', accent: 0xff4fd8, cape: 0x4b1d8a, capeStyle: 2, mask: true },
    { name: 'Solar Flare',   accent: 0xff7a1f, cape: 0xffd329, capeStyle: 1, mask: true },
];

/**
 * The player avatar.
 *
 * Built as a hierarchy rather than one merged mesh so the limbs can be animated:
 * `left-arm`, `right-arm`, `left-leg` and `right-leg` are pivot Groups at the
 * shoulder and hip, and `cape` is a pivot at the collar that the renderer sways.
 * `weapons` holds one child per weapon index, in the order the HUD expects.
 */
export class CharacterBuilder {

    private static mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        return m;
    }

    /**
     * @param colorHex      primary suit colour chosen in the creator
     * @param accessoryType signature gear index (0-8), matching the creator list
     * @param suitIndex     index into SUIT_PRESETS; 0 is the plain architect suit
     */
    static createCharacter(colorHex: number, accessoryType = 0, suitIndex = 0): THREE.Group {
        const group = new THREE.Group();
        const preset = SUIT_PRESETS[suitIndex] ?? SUIT_PRESETS[0];
        const isHero = suitIndex > 0;

        const suitMat = new THREE.MeshStandardMaterial({
            color: colorHex, roughness: isHero ? 0.35 : 0.45, metalness: isHero ? 0.55 : 0.7,
            emissive: colorHex, emissiveIntensity: isHero ? 0.14 : 0.2,
        });
        const accentMat = new THREE.MeshStandardMaterial({
            color: preset.accent, roughness: 0.3, metalness: 0.75,
            emissive: preset.accent, emissiveIntensity: isHero ? 0.5 : 0.12,
        });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.8, metalness: 0.2 });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8b98f, roughness: 0.85, metalness: 0.0 });
        const hairMat = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.9 });

        // ── Torso: chest → ribs → waist taper, so it is not one flat slab ────
        group.add(this.mesh(new THREE.BoxGeometry(1.16, 0.62, 0.56), suitMat, 0, 2.72, 0));   // chest
        group.add(this.mesh(new THREE.BoxGeometry(1.02, 0.44, 0.5), suitMat, 0, 2.26, 0));    // ribs
        group.add(this.mesh(new THREE.BoxGeometry(0.8, 0.42, 0.46), suitMat, 0, 1.9, 0));     // waist
        group.add(this.mesh(new THREE.BoxGeometry(0.92, 0.24, 0.5), accentMat, 0, 1.62, 0));  // belt
        group.add(this.mesh(new THREE.BoxGeometry(0.2, 0.18, 0.1), accentMat, 0, 1.62, 0.26));// buckle
        group.add(this.mesh(new THREE.BoxGeometry(0.86, 0.3, 0.46), darkMat, 0, 1.42, 0));    // hips

        if (isHero) {
            // Chest emblem: a rotated square reads as a hero crest at any range
            const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.06), accentMat);
            emblem.position.set(0, 2.76, 0.3);
            emblem.rotation.z = Math.PI / 4;
            group.add(emblem);
        }

        // ── Head ─────────────────────────────────────────────────────────────
        const headGroup = new THREE.Group();
        headGroup.name = 'head';
        headGroup.position.y = 3.5;
        group.add(headGroup);

        headGroup.add(this.mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), skinMat, 0, -0.42, 0));  // neck
        headGroup.add(this.mesh(new THREE.BoxGeometry(0.64, 0.66, 0.62), skinMat));               // skull
        headGroup.add(this.mesh(new THREE.BoxGeometry(0.5, 0.16, 0.12), skinMat, 0, -0.28, 0.3)); // jaw
        [0.34, -0.34].forEach(x => headGroup.add(this.mesh(new THREE.BoxGeometry(0.08, 0.2, 0.14), skinMat, x, 0, 0))); // ears

        if (preset.mask) {
            // Cowl + domino mask with glowing lenses
            headGroup.add(this.mesh(new THREE.BoxGeometry(0.68, 0.34, 0.66), suitMat, 0, 0.24, 0));
            headGroup.add(this.mesh(new THREE.BoxGeometry(0.7, 0.2, 0.16), suitMat, 0, 0.06, 0.3));
            const lens = new THREE.MeshStandardMaterial({
                color: preset.accent, emissive: preset.accent, emissiveIntensity: 2.4,
            });
            [0.16, -0.16].forEach(x => headGroup.add(this.mesh(new THREE.BoxGeometry(0.18, 0.08, 0.05), lens, x, 0.06, 0.35)));
        } else {
            // Hair cap + fringe, plus a real face
            headGroup.add(this.mesh(new THREE.BoxGeometry(0.68, 0.3, 0.66), hairMat, 0, 0.28, 0));
            headGroup.add(this.mesh(new THREE.BoxGeometry(0.68, 0.16, 0.06), hairMat, 0, 0.14, 0.32));
            const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
            const pupil = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.4 });
            [0.15, -0.15].forEach(x => {
                headGroup.add(this.mesh(new THREE.BoxGeometry(0.16, 0.12, 0.04), white, x, 0.04, 0.32));
                headGroup.add(this.mesh(new THREE.BoxGeometry(0.07, 0.09, 0.05), pupil, x, 0.04, 0.34));
                headGroup.add(this.mesh(new THREE.BoxGeometry(0.18, 0.05, 0.05), hairMat, x, 0.15, 0.33)); // brow
            });
            headGroup.add(this.mesh(new THREE.BoxGeometry(0.11, 0.16, 0.13), skinMat, 0, -0.08, 0.33));    // nose
            headGroup.add(this.mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), darkMat, 0, -0.22, 0.33));     // mouth
            // AR visor accent keeps the cyber look on the plain suit
            const visor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.08), new THREE.MeshStandardMaterial({
                color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 1.6, transparent: true, opacity: 0.85,
            }));
            visor.position.set(0, 0.16, 0.32);
            headGroup.add(visor);
        }

        // ── Arms: pivot at the shoulder so they can swing ────────────────────
        const buildArm = (side: 1 | -1, name: string) => {
            const pivot = new THREE.Group();
            pivot.name = name;
            pivot.position.set(side * 0.72, 2.86, 0);
            // Everything below hangs downward from the pivot
            pivot.add(this.mesh(new THREE.BoxGeometry(0.36, 0.3, 0.4), accentMat, 0, 0.02, 0));   // pauldron
            pivot.add(this.mesh(new THREE.BoxGeometry(0.26, 0.62, 0.26), suitMat, 0, -0.45, 0));  // upper arm
            pivot.add(this.mesh(new THREE.BoxGeometry(0.22, 0.16, 0.24), darkMat, 0, -0.8, 0));   // elbow
            pivot.add(this.mesh(new THREE.BoxGeometry(0.24, 0.56, 0.24), suitMat, 0, -1.14, 0));  // forearm
            pivot.add(this.mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), accentMat, 0, -1.46, 0));   // gauntlet
            pivot.add(this.mesh(new THREE.BoxGeometry(0.24, 0.26, 0.22), skinMat, 0, -1.66, 0));  // hand
            group.add(pivot);
            return pivot;
        };
        buildArm(-1, 'left-arm');
        const rightArm = buildArm(1, 'right-arm');

        // ── Legs: pivot at the hip ───────────────────────────────────────────
        const buildLeg = (side: 1 | -1, name: string) => {
            const pivot = new THREE.Group();
            pivot.name = name;
            pivot.position.set(side * 0.27, 1.42, 0);
            pivot.add(this.mesh(new THREE.BoxGeometry(0.36, 0.74, 0.36), suitMat, 0, -0.4, 0));     // thigh
            pivot.add(this.mesh(new THREE.BoxGeometry(0.3, 0.14, 0.32), darkMat, 0, -0.82, 0));     // knee
            pivot.add(this.mesh(new THREE.BoxGeometry(0.3, 0.62, 0.3), suitMat, 0, -1.18, 0));      // shin
            pivot.add(this.mesh(new THREE.BoxGeometry(0.36, 0.34, 0.34), accentMat, 0, -1.5, 0));   // boot cuff
            pivot.add(this.mesh(new THREE.BoxGeometry(0.36, 0.16, 0.52), darkMat, 0, -1.66, 0.08)); // foot
            group.add(pivot);
        };
        buildLeg(-1, 'left-leg');
        buildLeg(1, 'right-leg');

        // ── Cape: pivot at the collar so it can sway ─────────────────────────
        if (preset.capeStyle > 0) {
            const capePivot = new THREE.Group();
            capePivot.name = 'cape';
            capePivot.position.set(0, 3.0, -0.3);
            const capeMat = new THREE.MeshStandardMaterial({
                color: preset.cape, roughness: 0.65, metalness: 0.1,
                side: THREE.DoubleSide, emissive: preset.cape, emissiveIntensity: 0.12,
            });
            const len = preset.capeStyle === 2 ? 2.6 : 1.5;
            capePivot.add(this.mesh(new THREE.PlaneGeometry(1.5, len), capeMat, 0, -len / 2, 0));
            // A narrower lower panel gives the cape a tapered silhouette
            capePivot.add(this.mesh(new THREE.PlaneGeometry(1.1, len * 0.5), capeMat, 0, -len - len * 0.25, 0.06));
            [0.42, -0.42].forEach(x => capePivot.add(this.mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), accentMat, x, 0.06, 0.14)));
            group.add(capePivot);
        }

        this.addAccessory(group, accessoryType, colorHex, darkMat);
        this.addWeapons(group, rightArm);

        return group;
    }

    /** Signature gear from the creator dropdown. Indices match the HTML list. */
    private static addAccessory(group: THREE.Group, type: number, colorHex: number, darkMat: THREE.Material) {
        switch (type) {
            case 0: {  // Standard Jetpack
                group.add(this.mesh(new THREE.BoxGeometry(0.8, 1.2, 0.5), darkMat, 0, 2.4, -0.48));
                const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x00ffff, emissiveIntensity: 0.6 });
                [0.3, -0.3].forEach(x => group.add(this.mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.4), nozzleMat, x, 1.7, -0.48)));
                break;
            }
            case 1: {  // Cyber Wings
                const wingMat = new THREE.MeshStandardMaterial({
                    color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 1.0, transparent: true, opacity: 0.7,
                });
                [1, -1].forEach(s => {
                    const wing = this.mesh(new THREE.BoxGeometry(3.0, 0.8, 0.1), wingMat, s * 1.8, 3.0, -0.4);
                    wing.rotation.z = s * Math.PI / 4;
                    group.add(wing);
                });
                break;
            }
            case 2: {  // Neon Cape — a second, glowing layer
                const cape = this.mesh(new THREE.PlaneGeometry(1.5, 3.0), new THREE.MeshStandardMaterial({
                    color: 0xff00ff, emissive: 0xff00ff, emissiveIntensity: 0.6,
                    side: THREE.DoubleSide, transparent: true, opacity: 0.8,
                }), 0, 1.7, -0.44);
                cape.rotation.x = 0.15;
                group.add(cape);
                break;
            }
            case 3: {  // Drone Companion
                const drone = new THREE.Group();
                drone.name = 'drone';
                drone.add(this.mesh(new THREE.SphereGeometry(0.4, 12, 12), new THREE.MeshStandardMaterial({
                    color: 0xffaa00, emissive: 0xffaa00, emissiveIntensity: 1.0,
                })));
                const ring = this.mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 32), new THREE.MeshStandardMaterial({
                    color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2,
                }));
                ring.rotation.x = Math.PI / 2;
                drone.add(ring);
                drone.position.set(1.8, 4.5, 0.8);
                group.add(drone);
                break;
            }
            case 4: {  // Shoulder Turret
                const turret = new THREE.Group();
                turret.add(this.mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), darkMat));
                const barrel = this.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8), new THREE.MeshStandardMaterial({
                    color: 0x222222, emissive: 0xff0000, emissiveIntensity: 0.6,
                }), 0, 0, 0.4);
                barrel.rotation.x = Math.PI / 2;
                turret.add(barrel);
                turret.position.set(-0.72, 3.2, 0);
                group.add(turret);
                break;
            }
            case 5: {  // Halo Ring
                const halo = this.mesh(new THREE.TorusGeometry(0.6, 0.08, 12, 48), new THREE.MeshStandardMaterial({
                    color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 3.0,
                }), 0, 4.5, 0);
                halo.name = 'halo';
                halo.rotation.x = Math.PI / 2;
                group.add(halo);
                break;
            }
            case 6: {  // Cyber Katana, sheathed across the back
                const katana = new THREE.Group();
                katana.add(this.mesh(new THREE.BoxGeometry(0.05, 2.5, 0.15), new THREE.MeshStandardMaterial({
                    color: 0xcccccc, metalness: 1.0, emissive: 0x00ffff, emissiveIntensity: 0.5,
                })));
                katana.add(this.mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), darkMat, 0, -1.5, 0));
                katana.position.set(-0.7, 2.3, -0.5);
                katana.rotation.z = Math.PI / 3.5;
                group.add(katana);
                break;
            }
            case 7: {  // Spiked Armour
                const spikeMat = new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.5 });
                for (let i = 0; i < 8; i++) {
                    const spike = this.mesh(new THREE.ConeGeometry(0.15, 0.6, 4), spikeMat,
                        i % 2 === 0 ? 0.62 : -0.62, 2.0 + Math.floor(i / 2) * 0.32, 0.34);
                    spike.rotation.x = Math.PI / 2;
                    group.add(spike);
                }
                break;
            }
            case 8: {  // Wizard Hat
                const hat = new THREE.Group();
                hat.add(this.mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.05), darkMat));
                hat.add(this.mesh(new THREE.ConeGeometry(0.5, 1.2, 8), new THREE.MeshStandardMaterial({
                    color: 0x111111, emissive: colorHex, emissiveIntensity: 0.3,
                }), 0, 0.6, 0));
                hat.position.y = 4.05;
                group.add(hat);
                break;
            }
        }
    }

    /**
     * Weapon models, parented to the right arm so they track the hand when it
     * swings. Child order is the weapon index: 0 pistol, 1 SMG, 2 plasma,
     * 3 rocket; index 4 (fists) simply hides them all.
     */
    private static addWeapons(group: THREE.Group, rightArm: THREE.Group) {
        const weaponGroup = new THREE.Group();
        weaponGroup.name = 'weapons';
        weaponGroup.position.set(0, -1.62, 0.34);
        rightArm.add(weaponGroup);
        // Kept discoverable from the root too, so existing lookups still work.
        group.userData.weapons = weaponGroup;

        const metalDark = new THREE.MeshStandardMaterial({ color: 0x1c1c20, metalness: 0.85, roughness: 0.35 });
        const gunGrey = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.4 });

        // 0 — Pistol
        const pistol = new THREE.Group();
        pistol.name = 'weapon-pistol';
        pistol.add(this.mesh(new THREE.BoxGeometry(0.16, 0.18, 0.7), gunGrey, 0, 0, 0.25));
        const pBarrel = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3), metalDark, 0, 0.02, 0.6);
        pBarrel.rotation.x = Math.PI / 2;
        pistol.add(pBarrel);
        const pGrip = this.mesh(new THREE.BoxGeometry(0.14, 0.34, 0.2), metalDark, 0, -0.24, 0.02);
        pGrip.rotation.x = 0.25;
        pistol.add(pGrip);
        weaponGroup.add(pistol);

        // 1 — SMG
        const smg = new THREE.Group();
        smg.name = 'weapon-smg';
        smg.add(this.mesh(new THREE.BoxGeometry(0.18, 0.22, 1.0), metalDark, 0, 0, 0.3));
        const sBarrel = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5), gunGrey, 0, 0.02, 0.95);
        sBarrel.rotation.x = Math.PI / 2;
        smg.add(sBarrel);
        smg.add(this.mesh(new THREE.BoxGeometry(0.12, 0.5, 0.18), gunGrey, 0, -0.34, 0.25));
        const sGrip = this.mesh(new THREE.BoxGeometry(0.12, 0.28, 0.16), metalDark, 0, -0.22, -0.1);
        sGrip.rotation.x = 0.3;
        smg.add(sGrip);
        smg.visible = false;
        weaponGroup.add(smg);

        // 2 — Plasma Blaster
        const plasma = new THREE.Group();
        plasma.name = 'weapon-plasma';
        plasma.add(this.mesh(new THREE.BoxGeometry(0.3, 0.4, 1.2), new THREE.MeshStandardMaterial({ color: 0x222222 })));
        const plBarrel = this.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8), new THREE.MeshStandardMaterial({
            color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 1.4,
        }), 0, 0, 0.6);
        plBarrel.rotation.x = Math.PI / 2;
        plasma.add(plBarrel);
        plasma.visible = false;
        weaponGroup.add(plasma);

        // 3 — Rocket Launcher
        const rocket = new THREE.Group();
        rocket.name = 'weapon-rocket';
        rocket.add(this.mesh(new THREE.BoxGeometry(0.5, 0.5, 2.0), new THREE.MeshStandardMaterial({ color: 0x444444 })));
        const rTip = this.mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4), new THREE.MeshStandardMaterial({
            color: 0xff3300, emissive: 0xff3300, emissiveIntensity: 1.2,
        }), 0, 0, 1.0);
        rTip.rotation.x = Math.PI / 2;
        rocket.add(rTip);
        rocket.visible = false;
        weaponGroup.add(rocket);
    }
}
