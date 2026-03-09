import * as THREE from 'three';

export class CharacterBuilder {
    static createCharacter(colorHex: number, accessoryType: number = 0): THREE.Group {
        const group = new THREE.Group();
        
        const mat = new THREE.MeshStandardMaterial({ 
            color: colorHex, 
            roughness: 0.4, 
            metalness: 0.8,
            emissive: colorHex,
            emissiveIntensity: 0.2
        });
        
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffdbac, roughness: 0.9 });

        // Torso
        const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1.5, 0.6), mat);
        body.position.y = 2.25; 
        body.castShadow = true;
        group.add(body);

        // Head
        const headGroup = new THREE.Group();
        headGroup.position.y = 3.4;
        const skull = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), darkMat);
        headGroup.add(skull);
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.3, 0.1), new THREE.MeshStandardMaterial({ 
            color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 2.0, transparent: true, opacity: 0.8 
        }));
        visor.position.set(0, 0.1, 0.35);
        headGroup.add(visor);
        const face = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.1), skinMat);
        face.position.set(0, 0, 0.31);
        headGroup.add(face);
        group.add(headGroup);

        // --- ANIMATABLE LEGS ---
        const legGeo = new THREE.BoxGeometry(0.4, 1.5, 0.4);
        
        const lLegGroup = new THREE.Group();
        lLegGroup.position.set(-0.25, 1.5, 0); // Pivot at hip
        const lLeg = new THREE.Mesh(legGeo, mat);
        lLeg.position.y = -0.75;
        lLegGroup.add(lLeg);
        lLegGroup.name = "left-leg";
        group.add(lLegGroup);
        
        const rLegGroup = new THREE.Group();
        rLegGroup.position.set(0.25, 1.5, 0); // Pivot at hip
        const rLeg = new THREE.Mesh(legGeo, mat);
        rLeg.position.y = -0.75;
        rLegGroup.add(rLeg);
        rLegGroup.name = "right-leg";
        group.add(rLegGroup);

        // Accessories
        if (accessoryType === 0) { // Standard Jetpack
            const pack = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.5), darkMat);
            pack.position.set(0, 2.25, -0.5);
            group.add(pack);
            const nozzle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.4), new THREE.MeshStandardMaterial({color: 0x333333, emissive: 0x00ffff, emissiveIntensity: 0.5}));
            nozzle1.position.set(0.3, 1.6, -0.5); group.add(nozzle1);
            const nozzle2 = nozzle1.clone(); nozzle2.position.x = -0.3; group.add(nozzle2);
        } else if (accessoryType === 1) { // Cyber Wings
            const wingGeo = new THREE.BoxGeometry(3.0, 0.8, 0.1);
            const wingMat = new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 1.0, transparent: true, opacity: 0.7 });
            const lWing = new THREE.Mesh(wingGeo, wingMat);
            lWing.position.set(1.8, 2.8, -0.4); lWing.rotation.z = Math.PI/4;
            const rWing = new THREE.Mesh(wingGeo, wingMat);
            rWing.position.set(-1.8, 2.8, -0.4); rWing.rotation.z = -Math.PI/4;
            group.add(lWing, rWing);
        } else if (accessoryType === 2) { // Neon Cape
            const cape = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.0), new THREE.MeshStandardMaterial({ color: 0xff00ff, emissive: 0xff00ff, emissiveIntensity: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
            cape.position.set(0, 1.5, -0.4); cape.rotation.x = 0.15;
            group.add(cape);
        } else if (accessoryType === 3) { // Drone Pet
            const drone = new THREE.Group();
            const droneBody = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 12), new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xffaa00, emissiveIntensity: 1.0 }));
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff }));
            ring.rotation.x = Math.PI/2;
            drone.add(droneBody, ring);
            drone.position.set(1.8, 4.5, 0.8);
            group.add(drone);
        } else if (accessoryType === 4) { // Shoulder Turret
            const turret = new THREE.Group();
            const base = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), darkMat);
            const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8), new THREE.MeshStandardMaterial({color: 0x222222, emissive: 0xff0000, emissiveIntensity: 0.5}));
            barrel.rotation.x = Math.PI/2; barrel.position.z = 0.4;
            turret.add(base, barrel);
            turret.position.set(-0.7, 3.2, 0);
            group.add(turret);
        } else if (accessoryType === 5) { // Halo Ring
            const halo = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 12, 48), new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 3.0 }));
            halo.position.set(0, 4.5, 0);
            halo.rotation.x = Math.PI / 2;
            group.add(halo);
        } else if (accessoryType === 6) { // Katana
            const katana = new THREE.Group();
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.5, 0.15), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1.0, emissive: 0x00ffff, emissiveIntensity: 0.5 }));
            const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), darkMat);
            hilt.position.y = -1.5;
            katana.add(blade, hilt);
            katana.position.set(-0.7, 2.2, -0.5); katana.rotation.z = Math.PI/3.5;
            group.add(katana);
        } else if (accessoryType === 7) { // Spiky Armor
            for(let i=0; i<8; i++) {
                const spike = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, 4), new THREE.MeshStandardMaterial({color: colorHex, emissive: colorHex, emissiveIntensity: 0.5}));
                spike.position.set((i%2==0?0.6:-0.6), 1.8 + (i*0.3), 0.4);
                spike.rotation.x = Math.PI/2;
                group.add(spike);
            }
        } else if (accessoryType === 8) { // Wizard Hat
            const hat = new THREE.Group();
            const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.05), darkMat);
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 8), new THREE.MeshStandardMaterial({color: 0x111111, emissive: colorHex, emissiveIntensity: 0.2}));
            cone.position.y = 0.6;
            hat.add(brim, cone);
            hat.position.y = 4.0;
            group.add(hat);
        }

        // --- WEAPONS ---
        const weaponGroup = new THREE.Group();
        weaponGroup.name = "weapons";
        weaponGroup.position.set(0.6, 2.5, 0.4);
        group.add(weaponGroup);

        // Plasma Blaster
        const plasma = new THREE.Group();
        plasma.name = "weapon-plasma";
        const pBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 1.2), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        const pBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8), new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff }));
        pBarrel.rotation.x = Math.PI / 2; pBarrel.position.z = 0.6;
        plasma.add(pBody, pBarrel);
        plasma.visible = true; // Default
        weaponGroup.add(plasma);

        // Rocket Launcher
        const rocket = new THREE.Group();
        rocket.name = "weapon-rocket";
        const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 2.0), new THREE.MeshStandardMaterial({ color: 0x444444 }));
        const rTip = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4), new THREE.MeshStandardMaterial({ color: 0xff3300, emissive: 0xff3300 }));
        rTip.rotation.x = Math.PI / 2; rTip.position.z = 1.0;
        rocket.add(rBody, rTip);
        rocket.visible = false;
        weaponGroup.add(rocket);

        return group;
    }
}
