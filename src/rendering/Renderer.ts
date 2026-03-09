import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { defineQuery } from 'bitecs';
import { Position, Renderable, VisualSettings } from '../entities/Components';
import { BuildingType, BuildingConfigs, NeuralLandmarks } from '../buildings/BuildingTypes';
import { TextureBuilder } from './TextureBuilder';
import { BuildingBuilder } from './BuildingBuilder';
import { VehicleBuilder } from './VehicleBuilder';
import { CharacterBuilder } from './CharacterBuilder';
import { CitizenBuilder } from './CitizenBuilder';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PlayerController } from '../characters/player/PlayerController';

export enum CameraMode { Mayor, FirstPerson, ThirdPerson }

export class Renderer {
    public scene = new THREE.Scene();
    public camera: THREE.PerspectiveCamera;
    public renderer!: THREE.WebGLRenderer;
    public orbitControls!: OrbitControls;
    public fpsControls!: PointerLockControls;
    public cameraMode = CameraMode.Mayor;
    public isFPSMode = false;
    
    public minimapCamera!: THREE.OrthographicCamera;
    public dummy = new THREE.Object3D();
    public clock = new THREE.Clock();
    
    public instancedMeshes = new Map<BuildingType, THREE.InstancedMesh>();
    public sky!: Sky;
    public sun = new THREE.Vector3();
    public ambientLight!: THREE.AmbientLight;
    public hemiLight!: THREE.HemisphereLight;
    public dirLight!: THREE.DirectionalLight;
    
    public vehicleMesh!: THREE.InstancedMesh;
    public policeMesh!: THREE.InstancedMesh;
    public bikeMesh!: THREE.InstancedMesh;
    public vehicleData: any[] = [];
    
    public planeMesh!: THREE.InstancedMesh;
    public planeData: any[] = [];
    
    public maleCitizenMesh!: THREE.InstancedMesh;
    public femaleCitizenMesh!: THREE.InstancedMesh;
    public citizenData: any[] = [];
    
    private particles: { mesh: THREE.Points, life: number }[] = [];
    private projectiles: { mesh: THREE.Mesh, body: any, life: number, type: string }[] = [];
    
    private crosshairEl: HTMLElement | null;
    private promptEl: HTMLElement | null;
    
    public characterMesh: THREE.Group | null = null;
    public playerGroup = new THREE.Group();
    public playerController: PlayerController | null = null;
    public physics: PhysicsWorld | null = null;
    
    public playerHealth = 100;
    public ridingCarId = -1;
    public ridingBikeId = -1;
    public jetpackActive = false;
    public ridingPlane = false;
    public currentWeaponIndex = 0;
    
    public isInteriorMode = false;
    public interiorGroup = new THREE.Group();
    private savedExteriorPos = new THREE.Vector3();
    
    private shakeIntensity = 0;
    private muzzleFlash!: THREE.PointLight;
    
    public timeOfDay = 12;
    public fps = 0;
    public isRaining = false;
    public rainSystem!: THREE.Points;
    private frames = 0;
    private prevTime = 0;
    
    private zoomDistance = 15;
    private targetZoomDistance = 15;
    private labelPool: HTMLElement[] = [];
    
    public renderQuery = defineQuery([Position, Renderable]);
    
    private currentTrack = 1;
    private radioAudio: HTMLAudioElement | null = null;
    private playerPlaneMesh!: THREE.Mesh;
    private playerCarMesh!: THREE.Mesh;

    constructor(canvasId: string) {
        const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
        this.promptEl = document.getElementById('interaction-prompt');
        this.crosshairEl = document.getElementById('crosshair');
        
        this.scene.background = new THREE.Color(0x050510);
        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200000);
        this.camera.position.set(400, 600, 400);
        this.camera.lookAt(0, 0, 0);
        
        this.playerGroup.add(this.camera);
        this.scene.add(this.playerGroup);
        
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.3;
        
        this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
        this.orbitControls.enableDamping = true;
        this.orbitControls.target.set(0, 0, 0);
        this.orbitControls.update();
        
        this.fpsControls = new PointerLockControls(this.camera, document.body);
        
        // GTA RADAR STYLE CAMERA
        this.minimapCamera = new THREE.OrthographicCamera(-1200, 1200, 900, -900, 1, 10000);
        this.minimapCamera.position.set(0, 5000, 0);
        this.minimapCamera.lookAt(0, 0, 0);
        this.minimapCamera.layers.enable(1); // Enable minimap layer
        
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        this.scene.add(this.ambientLight);
        this.hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x111115, 1.0);
        this.scene.add(this.hemiLight);
        this.dirLight = new THREE.DirectionalLight(0xffffff, 2.5);
        this.dirLight.position.set(1000, 2000, 1000);
        this.dirLight.castShadow = true;
        this.scene.add(this.dirLight);
        
        this.sky = new Sky();
        this.sky.scale.setScalar(150000);
        this.scene.add(this.sky);
        
        this.setupEnvironment();
        this.setupTraffic();
        this.setupHomeBase();
        this.setupCitizens();
        this.setupFlights();
        this.initInstancedMeshes();
        this.setupInterior();
        this.setupInput();
        this.setupLabels();

        this.muzzleFlash = new THREE.PointLight(0x00ffff, 0, 15);
        this.scene.add(this.muzzleFlash);
        
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
        
        window.addEventListener('wheel', (e) => {
            if (this.cameraMode === CameraMode.ThirdPerson) {
                this.targetZoomDistance = THREE.MathUtils.clamp(this.targetZoomDistance + e.deltaY * 0.01, 5, 40);
            }
        });

        canvas.addEventListener('mousedown', () => {
            if (this.isFPSMode) this.fpsControls.lock();
        });
    }

    public switchWeapon(idx: number) {
        this.currentWeaponIndex = idx;
        if (!this.characterMesh) return;
        const weapons = this.characterMesh.getObjectByName("weapons");
        if (weapons) { weapons.children.forEach((w, i) => w.visible = (i === idx)); }
        const names = ["PLASMA BLASTER", "ROCKET LAUNCHER", "FISTS"];
        (window as any).__GAME_UI__?.setWeapon(names[idx]);
        (window as any).__GAME_UI__?.logFeed(`EQUIPPED: ${names[idx]}`);
    }

    public toggleVehicle() {
        if (this.ridingCarId >= 0 || this.ridingBikeId >= 0) {
            this.ridingCarId = -1; this.ridingBikeId = -1;
            (window as any).__GAME_UI__?.logFeed("EXITED VEHICLE.");
        } else {
            const charPos = this.characterMesh?.position || new THREE.Vector3();
            if (this.playerCarMesh && charPos.distanceTo(this.playerCarMesh.position) < 30) {
                this.ridingCarId = 0;
                this.playerController?.setPosition(this.playerCarMesh.position.clone().add(new THREE.Vector3(0, 2, 0)));
                (window as any).__GAME_UI__?.logFeed("LINKED TO PERSONAL TRANSPORT.");
            } else {
                this.ridingCarId = 0;
                (window as any).__GAME_UI__?.logFeed("LINKED TO NEURAL TRANSPORT.");
            }
        }
    }

    public toggleJetpack() {
        this.jetpackActive = !this.jetpackActive;
        (window as any).__GAME_UI__?.logFeed(this.jetpackActive ? "JETPACK ONLINE." : "JETPACK OFFLINE.");
    }

    public toggleRadio() {
        if (!this.radioAudio) {
            this.radioAudio = new Audio(`music/track${this.currentTrack}.mp3`);
            this.radioAudio.loop = true;
        }
        if (this.radioAudio.paused) {
            this.radioAudio.play().catch(e => console.log("Radio track1.mp3 error", e));
            (window as any).__GAME_UI__?.logFeed("RADIO: ON - TRACK " + this.currentTrack);
        } else {
            this.radioAudio.pause();
            (window as any).__GAME_UI__?.logFeed("RADIO: OFF");
        }
    }

    public skipTrack() {
        this.currentTrack = this.currentTrack === 1 ? 2 : 1;
        if (this.radioAudio) {
            this.radioAudio.src = `music/track${this.currentTrack}.mp3`;
            this.radioAudio.play().catch(e => console.log("Radio error"));
            (window as any).__GAME_UI__?.logFeed("RADIO: TRACK " + this.currentTrack);
        }
    }

    public togglePlane() {
        this.ridingPlane = !this.ridingPlane;
        this.jetpackActive = this.ridingPlane;
        (window as any).__GAME_UI__?.logFeed(this.ridingPlane ? "BOARDED JET." : "EXITED JET.");
    }

    private createImpactFX(pos: THREE.Vector3, type: 'blood' | 'spark') {
        const count = type === 'blood' ? 20 : 10;
        const color = type === 'blood' ? 0xff0000 : 0xffff00;
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(count * 3);
        const velocities: THREE.Vector3[] = [];
        for (let i = 0; i < count; i++) {
            positions[i*3] = pos.x; positions[i*3+1] = pos.y; positions[i*3+2] = pos.z;
            velocities.push(new THREE.Vector3((Math.random()-0.5)*2, Math.random()*2, (Math.random()-0.5)*2));
        }
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({ color, size: 0.1, transparent: true });
        const points = new THREE.Points(geo, mat);
        this.scene.add(points);
        this.particles.push({ mesh: points, life: 1.0 });
        (points as any).velocities = velocities;
    }

    private createExplosionFX(pos: THREE.Vector3) {
        const count = 50;
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(count * 3);
        const vels: THREE.Vector3[] = [];
        for (let i = 0; i < count; i++) {
            positions[i*3] = pos.x; positions[i*3+1] = pos.y; positions[i*3+2] = pos.z;
            vels.push(new THREE.Vector3((Math.random()-0.5)*15, Math.random()*15, (Math.random()-0.5)*15));
        }
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff4400, size: 1.0, transparent: true, blending: THREE.AdditiveBlending }));
        this.scene.add(points);
        this.particles.push({ mesh: points, life: 1.5 });
        (points as any).velocities = vels;
        const flash = new THREE.PointLight(0xffaa00, 100, 200);
        flash.position.copy(pos); this.scene.add(flash);
        setTimeout(() => this.scene.remove(flash), 100);
        this.shakeIntensity = 2.0;
    }

    private spawnProjectile(type: 'plasma' | 'rocket') {
        if (!this.physics) return;
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        const startPos = this.camera.getWorldPosition(new THREE.Vector3()).add(dir.clone().multiplyScalar(2));
        const geo = type === 'plasma' ? new THREE.SphereGeometry(0.1) : new THREE.CylinderGeometry(0.1, 0.1, 0.5);
        const mat = new THREE.MeshStandardMaterial({ color: type === 'plasma' ? 0x00ffff : 0xffaa00, emissive: type === 'plasma' ? 0x00ffff : 0xffaa00 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(startPos);
        if (type === 'rocket') mesh.rotation.x = Math.PI/2;
        this.scene.add(mesh);
        const bodyDesc = this.physics.RAPIER.RigidBodyDesc.dynamic().setTranslation(startPos.x, startPos.y, startPos.z);
        const body = this.physics.world.createRigidBody(bodyDesc);
        const colliderDesc = this.physics.RAPIER.ColliderDesc.ball(0.1);
        this.physics.world.createCollider(colliderDesc, body);
        const speed = type === 'plasma' ? 120 : 60;
        body.setLinvel({ x: dir.x * speed, y: dir.y * speed, z: dir.z * speed }, true);
        this.projectiles.push({ mesh, body, life: 3.0, type });
    }

    public async initPhysics() {
        this.physics = await PhysicsWorld.init();
        const groundBody = this.physics.world.createRigidBody(this.physics.RAPIER.RigidBodyDesc.fixed());
        this.physics.world.createCollider(this.physics.RAPIER.ColliderDesc.cuboid(30000, 0.1, 30000), groundBody);
        const intFloorBody = this.physics.world.createRigidBody(this.physics.RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2000, 0));
        this.physics.world.createCollider(this.physics.RAPIER.ColliderDesc.cuboid(50, 0.1, 50), intFloorBody);
        const intRoofBody = this.physics.world.createRigidBody(this.physics.RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2040, 0));
        this.physics.world.createCollider(this.physics.RAPIER.ColliderDesc.cuboid(50, 0.1, 50), intRoofBody);
        this.scene.fog = new THREE.FogExp2(0x050510, 0.00015);
    }

    private setupLabels() {
        const c = document.createElement('div');
        c.id = 'landmark-labels';
        Object.assign(c.style, { position: 'absolute', top: '0', left: '0', width: '100%', height: '100%', pointerEvents: 'none', overflow: 'hidden' });
        document.body.appendChild(c);
        for(let i=0; i<20; i++) {
            const el = document.createElement('div');
            Object.assign(el.style, { position: 'absolute', display: 'none', color: '#fff', background: 'rgba(0,0,0,0.7)', padding: '4px 8px', fontSize: '12px', fontWeight: 'bold', border: '1px solid #00ffff', borderRadius: '4px' });
            c.appendChild(el);
            this.labelPool.push(el);
        }
    }

    private updateLabels() {
        this.labelPool.forEach(l => l.style.display = 'none');
        if (this.isFPSMode) {
            const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
            let idx = 0;
            NeuralLandmarks.forEach(l => {
                if (idx < this.labelPool.length) {
                    const p = new THREE.Vector3(l.pos.x, 60, l.pos.z);
                    if (f.containsPoint(p)) {
                        const s = p.clone().project(this.camera);
                        const x = (s.x * 0.5 + 0.5) * window.innerWidth;
                        const y = (s.y * -0.5 + 0.5) * window.innerHeight;
                        const el = this.labelPool[idx++];
                        el.style.display = 'block'; el.style.left = x + 'px'; el.style.top = y + 'px';
                        el.innerText = l.name.toUpperCase();
                    }
                }
            });
        }
    }

    private setupInterior() {
        this.interiorGroup.position.set(0, 2000, 0);
        this.interiorGroup.visible = false;
        this.scene.add(this.interiorGroup);
        const floorGeo = new THREE.PlaneGeometry(100, 100);
        const floorMat = new THREE.MeshStandardMaterial({ map: TextureBuilder.generateInteriorFloorTexture(), roughness: 0.1, metalness: 0.2 });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        this.interiorGroup.add(floor);
        const ceilGeo = new THREE.PlaneGeometry(100, 100);
        const ceiling = new THREE.Mesh(ceilGeo, new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
        ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 40;
        this.interiorGroup.add(ceiling);
        const walls = new THREE.Mesh(new THREE.BoxGeometry(100, 40, 100), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.BackSide }));
        walls.position.y = 20; this.interiorGroup.add(walls);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(100.1, 1, 100.1), new THREE.MeshStandardMaterial({ color: 0x222222, side: THREE.BackSide }));
        trim.position.y = 0.5; this.interiorGroup.add(trim);
        const bedGroup = new THREE.Group();
        bedGroup.add(new THREE.Mesh(new THREE.BoxGeometry(16, 2, 22), new THREE.MeshStandardMaterial({ color: 0xffffff })), new THREE.Mesh(new THREE.BoxGeometry(17, 1.5, 23), new THREE.MeshStandardMaterial({ color: 0x333333 })));
        bedGroup.position.set(-30, 1, -25); this.interiorGroup.add(bedGroup);
        const deskGroup = new THREE.Group();
        deskGroup.add(new THREE.Mesh(new THREE.BoxGeometry(20, 1, 10), new THREE.MeshStandardMaterial({ color: 0x222222 })));
        deskGroup.position.set(30, 4, -40); this.interiorGroup.add(deskGroup);
        const tv = new THREE.Mesh(new THREE.PlaneGeometry(32, 18), new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, map: TextureBuilder.generateHologramTexture() }));
        tv.position.set(0, 15, -49.8); this.interiorGroup.add(tv);
        const light = new THREE.PointLight(0xffffff, 50, 150);
        light.position.set(0, 35, 0); this.interiorGroup.add(light);
    }

    private setupHomeBase() {
        const houseGroup = new THREE.Group();
        this.scene.add(houseGroup);
        const floorGeo = new THREE.PlaneGeometry(120, 120);
        const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.1, map: TextureBuilder.generateInteriorFloorTexture() });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.1, 0);
        houseGroup.add(floor);
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x00ffff, transparent: true, opacity: 0.3, metalness: 1.0, roughness: 0 });
        for(let i=0; i<4; i++) {
            const pillar = new THREE.Mesh(new THREE.BoxGeometry(4, 25, 4), glassMat);
            pillar.position.set(i < 2 ? 55 : -55, 12.5, i % 2 === 0 ? 55 : -55);
            houseGroup.add(pillar);
        }
        const core = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 32), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00ffff, emissiveIntensity: 2.0 }));
        core.position.set(0, 10, 0); houseGroup.add(core);
        const holo = new THREE.Mesh(new THREE.TorusGeometry(8, 0.2, 16, 100), new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff }));
        holo.rotation.x = Math.PI/2; holo.position.set(0, 10, 0); houseGroup.add(holo);
        const driveway = new THREE.Mesh(new THREE.PlaneGeometry(100, 60), new THREE.MeshStandardMaterial({color: 0x111111, roughness: 0.8, metalness: 0.2}));
        driveway.rotation.x = -Math.PI / 2; driveway.position.set(110, 0.05, 0);
        this.scene.add(driveway);
        const vehicleMat = new THREE.MeshStandardMaterial({ color: 0x00ffff, metalness: 0.9, roughness: 0.1 });
        this.playerCarMesh = new THREE.Mesh(VehicleBuilder.createRealisticCar(), vehicleMat);
        this.playerCarMesh.position.set(90, 0, -15); this.playerCarMesh.rotation.y = -Math.PI / 4;
        this.scene.add(this.playerCarMesh);
        const sBike = new THREE.Mesh(VehicleBuilder.createBike(), new THREE.MeshStandardMaterial({ color: 0xff00ff, emissive: 0xff00ff, emissiveIntensity: 0.5 }));
        sBike.position.set(85, 0, 15); sBike.rotation.y = -Math.PI / 3;
        this.scene.add(sBike);
        const sJet = new THREE.Mesh(VehicleBuilder.createPlane(), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1.0, roughness: 0 }));
        sJet.position.set(140, 0, -30); sJet.rotation.y = Math.PI / 2; sJet.scale.set(2.5, 2.5, 2.5);
        this.scene.add(sJet);
        
        const bldMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.9 });
        const neighborCoords = [{x: 150, z: 150, h: 400, color: 0x00ffff}, {x: -150, z: 150, h: 500, color: 0xff00ff}, {x: 150, z: -150, h: 350, color: 0xffff00}, {x: -150, z: -150, h: 600, color: 0x00ff00}];
        neighborCoords.forEach(c => {
            const geo = new THREE.BoxGeometry(60, c.h, 60); geo.translate(0, c.h/2, 0);
            const mesh = new THREE.Mesh(geo, bldMat); mesh.position.set(c.x, 0, c.z);
            mesh.layers.enable(1); // Show on minimap
            (mesh.material as THREE.MeshStandardMaterial).emissive.setHex(c.color); (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5;
            this.scene.add(mesh);
        });
    }

    private setupEnvironment() {
        const groundTex = TextureBuilder.generateUrbanGroundTexture();
        groundTex.repeat.set(60, 60);
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: 0xffffff, map: groundTex, roughness: 0.4, metalness: 0.2 }));
        ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
        this.scene.add(ground);

        // --- RIVERS & WATER ---
        const waterMat = new THREE.MeshStandardMaterial({ color: 0x00aaff, emissive: 0x004488, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.8 });
        const river1 = new THREE.Mesh(new THREE.PlaneGeometry(1200, 60000), waterMat);
        river1.rotation.x = -Math.PI / 2; river1.position.set(5000, 0.5, 0);
        river1.layers.enable(1); this.scene.add(river1);
        
        const river2 = new THREE.Mesh(new THREE.PlaneGeometry(60000, 1200), waterMat);
        river2.rotation.x = -Math.PI / 2; river2.position.set(0, 0.5, -5000);
        river2.layers.enable(1); this.scene.add(river2);

        // Central Pool
        const pool = new THREE.Mesh(new THREE.BoxGeometry(80, 1, 120), waterMat);
        pool.position.set(-100, 0.2, 0);
        this.scene.add(pool);

        const tlGeo = new THREE.CylinderGeometry(0.2, 0.2, 8);
        const lightBoxGeo = new THREE.BoxGeometry(0.8, 2.0, 0.8);
        for(let i=0; i<30; i++) {
            const tl = new THREE.Mesh(tlGeo, new THREE.MeshStandardMaterial({color: 0x333333}));
            tl.position.set((Math.random()-0.5)*3000, 4, (Math.random()-0.5)*3000);
            const box = new THREE.Mesh(lightBoxGeo, new THREE.MeshStandardMaterial({color: 0x111111, emissive: 0xff0000, emissiveIntensity: 2.0}));
            box.position.set(0, 4, 0); tl.add(box); this.scene.add(tl);
            setInterval(() => { const m = box.material as THREE.MeshStandardMaterial; m.emissive.setHex(m.emissive.getHex() === 0xff0000 ? 0x00ff00 : 0xff0000); }, 4000 + Math.random()*3000);
        }
        const rainGeo = new THREE.BufferGeometry();
        const rainCount = 15000;
        const rainPos = new Float32Array(rainCount * 3);
        const rainVels = [];
        for(let i=0; i<rainCount; i++) {
            rainPos[i*3] = (Math.random()-0.5)*400; rainPos[i*3+1] = Math.random()*400; rainPos[i*3+2] = (Math.random()-0.5)*400;
            rainVels.push(20 + Math.random()*10);
        }
        rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
        this.rainSystem = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xaaaaaa, size: 0.2, transparent: true, opacity: 0.6 }));
        (this.rainSystem as any).velocities = rainVels;
        this.rainSystem.visible = false; this.scene.add(this.rainSystem);
        this.playerPlaneMesh = new THREE.Mesh(VehicleBuilder.createPlane(), new THREE.MeshStandardMaterial({ color: 0x4444ff, metalness: 0.8 }));
        this.playerPlaneMesh.visible = false; this.playerPlaneMesh.scale.set(1.5, 1.5, 1.5); this.scene.add(this.playerPlaneMesh);
        
        const bldMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.9 });
        const cityCount = 5000; 
        const neonColors = [0x00ffff, 0xff00ff, 0xffff00, 0x00ff00, 0xff0000];
        [new THREE.BoxGeometry(1,1,1), new THREE.CylinderGeometry(0.5,0.5,1,6), new THREE.CylinderGeometry(0.1,0.8,1,4)].forEach(geo => {
            geo.translate(0, 0.5, 0);
            const mesh = new THREE.InstancedMesh(geo, bldMat, cityCount);
            for(let i=0; i<cityCount; i++) {
                const h = 100 + Math.random()*800, w = 30 + Math.random()*40, a = Math.random()*Math.PI*2, r = 1500 + Math.random()*25000;
                this.dummy.position.set(Math.cos(a)*r, 0, Math.sin(a)*r);
                this.dummy.scale.set(w, h, w);
                this.dummy.rotation.y = Math.random()*Math.PI;
                this.dummy.updateMatrix();
                mesh.setMatrixAt(i, this.dummy.matrix);
                mesh.setColorAt(i, new THREE.Color(neonColors[Math.floor(Math.random()*neonColors.length)]).lerp(new THREE.Color(0x050505), 0.4));
            }
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.frustumCulled = false; mesh.layers.enable(1); this.scene.add(mesh);
        });
    }

    private setupTraffic() {
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.9 });
        this.vehicleMesh = new THREE.InstancedMesh(VehicleBuilder.createRealisticCar(), mat, 1500);
        this.policeMesh = new THREE.InstancedMesh(VehicleBuilder.createPoliceCar(), mat, 100);
        this.bikeMesh = new THREE.InstancedMesh(VehicleBuilder.createBike(), mat, 200);
        for(let i=0; i<1500; i++) this.vehicleData.push({ pos: new THREE.Vector3((Math.random()-0.5)*4000, 0.5, (Math.random()-0.5)*4000), vel: new THREE.Vector3(0,0,30+Math.random()*40), isPolice: false, health: 100, isDead: false });
        for(let i=0; i<100; i++) this.vehicleData.push({ pos: new THREE.Vector3((Math.random()-0.5)*4000, 0.5, (Math.random()-0.5)*4000), vel: new THREE.Vector3(60,0,0), isPolice: true, health: 150, isDead: false });
        this.scene.add(this.vehicleMesh, this.policeMesh, this.bikeMesh);
    }

    private setupFlights() {
        this.planeMesh = new THREE.InstancedMesh(VehicleBuilder.createPlane(), new THREE.MeshStandardMaterial({ color: 0xffffff }), 20);
        for(let i=0; i<20; i++) this.planeData.push({ pos: new THREE.Vector3((Math.random()-0.5)*4000, 400, (Math.random()-0.5)*4000) });
        this.scene.add(this.planeMesh);
    }

    private setupCitizens() {
        const maleGeo = CitizenBuilder.createMaleCitizen();
        const femaleGeo = CitizenBuilder.createFemaleCitizen();
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
        this.maleCitizenMesh = new THREE.InstancedMesh(maleGeo, mat, 300);
        this.femaleCitizenMesh = new THREE.InstancedMesh(femaleGeo, mat, 300);
        for(let i=0; i<600; i++) {
            const gender = Math.random() > 0.5 ? 'male' : 'female';
            this.citizenData.push({ gender, pos: new THREE.Vector3((Math.random()-0.5)*1500, 0.5, (Math.random()-0.5)*1500), rot: Math.random()*Math.PI*2, speed: 2+Math.random()*3, health: 100, isDead: false, deathTimer: 0 });
        }
        this.scene.add(this.maleCitizenMesh, this.femaleCitizenMesh);
    }

    private initInstancedMeshes() {
        for (const [key, config] of Object.entries(BuildingConfigs)) {
            const type = Number(key) as BuildingType;
            if (type === BuildingType.Empty) continue;
            let geo: THREE.BufferGeometry;
            switch(type) {
                case BuildingType.LLMTower: geo = BuildingBuilder.createLLMTower(); break;
                case BuildingType.VLMVilla: geo = BuildingBuilder.createVLMVilla(); break;
                case BuildingType.Landmark: geo = BuildingBuilder.createLandmark(); break;
                case BuildingType.SingularityNexus: geo = BuildingBuilder.createSingularityNexus(); break;
                default: geo = BuildingBuilder.createSmallModel();
            }
            const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: TextureBuilder.generateBuildingTexture('#8899aa'), emissive: config.color, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.1 });
            const mesh = new THREE.InstancedMesh(geo, mat, 5000);
            mesh.count = 0; mesh.layers.enable(1); this.scene.add(mesh); this.instancedMeshes.set(type, mesh);
        }
    }

    public deployCharacter(color: number, acc: number) {
        if (this.characterMesh) this.scene.remove(this.characterMesh);
        const char = CharacterBuilder.createCharacter(color, acc);
        if (char) {
            this.characterMesh = char;
            this.scene.add(this.characterMesh);
            if (this.physics) {
                this.playerController = new PlayerController(this.characterMesh, this.camera, this.physics.world);
                this.cameraMode = CameraMode.ThirdPerson; this.isFPSMode = true; this.fpsControls.lock();
            }
        }
    }

    private setupInput() {
        window.addEventListener('keydown', (e) => {
            const ge = (window as any).__GAME_ENGINE__;
            if (e.code === 'KeyV') this.toggleCameraMode();
            else if (e.code === 'KeyE') this.toggleInterior(ge?.world);
            else if (e.code === 'Digit1') this.switchWeapon(0);
            else if (e.code === 'Digit2') this.switchWeapon(1);
            else if (e.code === 'Digit3') this.switchWeapon(2);
            else if (e.code === 'KeyF') this.toggleVehicle();
            else if (e.code === 'KeyG') this.togglePlane();
            else if (e.code === 'KeyJ') this.toggleJetpack();
            else if (e.code === 'KeyR') this.toggleRadio();
            else if (e.code === 'KeyT') this.skipTrack();
            else if (e.code === 'KeyO') { this.isRaining = !this.isRaining; this.scene.fog = new THREE.FogExp2(0x050510, this.isRaining ? 0.003 : 0.00015); }
            else if (e.code === 'KeyP') this.timeOfDay = (this.timeOfDay + 4) % 24;
        });
    }

    public toggleCameraMode() {
        this.cameraMode = (this.cameraMode + 1) % 3;
        this.isFPSMode = this.cameraMode !== CameraMode.Mayor;
        if (this.isFPSMode) { this.fpsControls.lock(); this.orbitControls.enabled = false; if (this.crosshairEl) this.crosshairEl.style.display = 'block'; }
        else { this.fpsControls.unlock(); this.orbitControls.enabled = true; if (this.crosshairEl) this.crosshairEl.style.display = 'none'; if (this.characterMesh) this.orbitControls.target.copy(this.characterMesh.position); this.orbitControls.update(); }
    }

    public toggleInterior(world: any) {
        if (!this.playerController || !this.characterMesh || !world) return;
        if (this.isInteriorMode) {
            const t = this.playerController.body.translation();
            if (new THREE.Vector3(t.x, t.y, t.z).distanceTo(new THREE.Vector3(-30, 1.5, -30)) < 15) { this.timeOfDay = (this.timeOfDay + 8) % 24; this.playerHealth = 100; return; }
            this.isInteriorMode = false; this.playerController.setPosition(this.savedExteriorPos); this.interiorGroup.visible = false;
        } else {
            let canEnter = false;
            NeuralLandmarks.forEach(l => { if (this.characterMesh!.position.distanceTo(new THREE.Vector3(l.pos.x, 0, l.pos.z)) < 50) canEnter = true; });
            if (!canEnter) { const ents = this.renderQuery(world); for (let i = 0; i < ents.length; i++) { const eid = ents[i]; if (this.characterMesh!.position.distanceTo(new THREE.Vector3(Position.x[eid], 0, Position.z[eid])) < 50) { canEnter = true; break; } } }
            if (canEnter) { this.isInteriorMode = true; const t = this.playerController.body.translation(); this.savedExteriorPos.set(t.x, t.y, t.z); this.interiorGroup.visible = true; this.playerController.setPosition(new THREE.Vector3(0, 2005, 0)); }
            else { (window as any).__GAME_UI__?.logFeed("TOO FAR FROM BUILDING TO ENTER."); }
        }
    }

    public getGridIntersection(mouse: THREE.Vector2): THREE.Vector3 | null {
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(mouse, this.camera);
        const target = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), target)) return target;
        return null;
    }

    public getInteriorIntersection(): THREE.Vector3 | null {
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        const intersects = raycaster.intersectObject(this.interiorGroup, true);
        return intersects.length > 0 ? intersects[0].point : null;
    }

    public shoot(): boolean {
        if (this.currentWeaponIndex < 2) {
            this.muzzleFlash.intensity = 20; this.muzzleFlash.color.setHex(this.currentWeaponIndex === 0 ? 0x00ffff : 0xffaa00);
            setTimeout(() => this.muzzleFlash.intensity = 0, 50); this.shakeIntensity = this.currentWeaponIndex === 0 ? 0.2 : 0.5;
            this.spawnProjectile(this.currentWeaponIndex === 0 ? 'plasma' : 'rocket');
        }
        return true;
    }

    private updateBuildings(world: any) {
        const ents = this.renderQuery(world);
        this.instancedMeshes.forEach(m => m.count = 0);
        const counts = new Map<BuildingType, number>();
        for (let i = 0; i < ents.length; i++) {
            const eid = ents[i], type = Renderable.type[eid] as BuildingType, mesh = this.instancedMeshes.get(type);
            if (!mesh) continue;
            const idx = counts.get(type) || 0;
            this.dummy.position.set(Position.x[eid], Position.y[eid], Position.z[eid]);
            this.dummy.scale.set(1, VisualSettings.scaleY[eid] || 1, 1);
            this.dummy.updateMatrix(); mesh.setMatrixAt(idx, this.dummy.matrix);
            mesh.setColorAt(idx, new THREE.Color(VisualSettings.color[eid] || BuildingConfigs[type].color));
            counts.set(type, idx + 1); mesh.count = idx + 1;
        }
        this.instancedMeshes.forEach(m => { m.instanceMatrix.needsUpdate = true; if(m.instanceColor) m.instanceColor.needsUpdate = true; });
    }

    private updateLife(dt: number) {
        let pI = 0, cI = 0;
        const playerPos = this.characterMesh?.position.clone() || new THREE.Vector3();
        this.vehicleData.forEach(d => {
            if (d.isDead) return;
            d.pos.addScaledVector(d.vel, dt);
            if (Math.abs(d.pos.x) > 5000) d.pos.x = -Math.sign(d.vel.x)*5000;
            if (Math.abs(d.pos.z) > 5000) d.pos.z = -Math.sign(d.vel.z)*5000;
            if (!this.isInteriorMode && this.playerController && d.pos.distanceTo(playerPos) < 4.0) {
                this.playerHealth -= 10;
                if (this.playerHealth <= 0) { this.playerHealth = 100; this.playerController.setPosition(new THREE.Vector3(0,5,0)); }
                const kb = d.vel.clone().normalize().multiplyScalar(15);
                this.playerController.body.setLinvel({x: kb.x, y: 10, z: kb.z}, true);
            }
            this.dummy.position.copy(d.pos); this.dummy.rotation.set(0, Math.atan2(d.vel.x, d.vel.z), 0); this.dummy.updateMatrix();
            if (d.isPolice && pI < this.policeMesh.count) this.policeMesh.setMatrixAt(pI++, this.dummy.matrix);
            else if (!d.isPolice && cI < this.vehicleMesh.count) this.vehicleMesh.setMatrixAt(cI++, this.dummy.matrix);
        });
        while(pI < this.policeMesh.count) { this.dummy.position.set(0,-100,0); this.dummy.updateMatrix(); this.policeMesh.setMatrixAt(pI++, this.dummy.matrix); }
        while(cI < this.vehicleMesh.count) { this.dummy.position.set(0,-100,0); this.dummy.updateMatrix(); this.vehicleMesh.setMatrixAt(cI++, this.dummy.matrix); }
        this.vehicleMesh.instanceMatrix.needsUpdate = true; this.policeMesh.instanceMatrix.needsUpdate = true;
        let mI = 0, fI = 0;
        this.citizenData.forEach(c => {
            const targetMesh = c.gender === 'male' ? this.maleCitizenMesh : this.femaleCitizenMesh;
            const targetIdx = c.gender === 'male' ? mI : fI;
            if (c.isDead) {
                c.deathTimer += dt; const fall = Math.min(c.deathTimer*5, Math.PI/2);
                this.dummy.position.set(c.pos.x, 0.5-Math.sin(fall)*0.5, c.pos.z); this.dummy.rotation.set(-fall, c.rot, 0);
                this.dummy.scale.setScalar(c.deathTimer > 5 ? Math.max(0, 1-(c.deathTimer-5)) : 1);
            } else {
                c.pos.x += Math.sin(c.rot)*c.speed*dt; c.pos.z += Math.cos(c.rot)*c.speed*dt;
                if (Math.abs(c.pos.x)>1000 || Math.abs(c.pos.z)>1000) c.rot += Math.PI;
                if (!this.isInteriorMode && this.playerController && c.pos.distanceTo(playerPos)<1.5) {
                    const push = new THREE.Vector3().subVectors(c.pos, playerPos).normalize();
                    c.pos.add(push.multiplyScalar(0.5)); c.rot += Math.PI;
                }
                this.dummy.position.set(c.pos.x, 0.5, c.pos.z); this.dummy.rotation.set(0, c.rot, 0); this.dummy.scale.setScalar(1);
            }
            this.dummy.updateMatrix();
            if (c.gender === 'male' && mI < this.maleCitizenMesh.count) this.maleCitizenMesh.setMatrixAt(mI++, this.dummy.matrix);
            else if (c.gender === 'female' && fI < this.femaleCitizenMesh.count) this.femaleCitizenMesh.setMatrixAt(fI++, this.dummy.matrix);
        });
        this.maleCitizenMesh.instanceMatrix.needsUpdate = true;
        this.femaleCitizenMesh.instanceMatrix.needsUpdate = true;
    }

    public update(world: any) {
        if (this.prevTime === 0) this.prevTime = performance.now();
        this.frames++; const now = performance.now();
        if (now >= this.prevTime + 1000) { this.fps = Math.round((this.frames*1000)/(now-this.prevTime)); this.frames=0; this.prevTime=now; }
        const dt = Math.min(0.1, this.clock.getDelta());
        if (this.physics) {
            this.physics.step();
            for (let i = this.projectiles.length-1; i>=0; i--) {
                const p = this.projectiles[i]; p.life -= dt; const t = p.body.translation(); p.mesh.position.set(t.x, t.y, t.z);
                let impacted = p.life <= 0;
                this.citizenData.forEach(c => {
                    if (c.isDead || impacted) return;
                    if (p.mesh.position.distanceTo(new THREE.Vector3(c.pos.x, 1.2, c.pos.z)) < 1.0) {
                        impacted = true; c.health -= (p.type==='plasma'?40:100); this.createImpactFX(p.mesh.position, 'blood');
                        if (c.health<=0) c.isDead=true;
                    }
                });
                this.vehicleData.forEach(v => {
                    if (v.isDead || impacted) return;
                    if (p.mesh.position.distanceTo(v.pos) < 3.0) {
                        impacted = true; v.health -= (p.type==='plasma'?50:150);
                        if (v.health <= 0) { v.isDead = true; this.createExplosionFX(v.pos); }
                        else { this.createImpactFX(p.mesh.position, 'spark'); }
                    }
                });
                if (impacted) { if(p.life>0) this.createImpactFX(p.mesh.position, 'spark'); this.scene.remove(p.mesh); this.physics.world.removeRigidBody(p.body); this.projectiles.splice(i, 1); }
            }
        }
        for (let i = this.particles.length-1; i>=0; i--) {
            const p = this.particles[i]; p.life -= dt; const pos = p.mesh.geometry.attributes.position.array as Float32Array; const vels = (p.mesh as any).velocities;
            for (let j=0; j<vels.length; j++) { pos[j*3]+=vels[j].x*dt; pos[j*3+1]+=vels[j].y*dt; pos[j*3+2]+=vels[j].z*dt; vels[j].y -= 9.8*dt; }
            p.mesh.geometry.attributes.position.needsUpdate = true; (p.mesh.material as THREE.PointsMaterial).opacity = p.life;
            if (p.life<=0) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); this.particles.splice(i, 1); }
        }
        this.updateBuildings(world); this.updateLife(dt);
        if (this.playerController && this.characterMesh) {
            this.playerController.update(dt, this.isFPSMode, this.cameraMode, () => { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); d.y=0; return d.normalize(); });
            this.playerGroup.position.copy(this.characterMesh.position);
            if (this.ridingPlane) { this.playerPlaneMesh.visible = true; this.playerPlaneMesh.position.copy(this.characterMesh.position); this.playerPlaneMesh.rotation.copy(this.characterMesh.rotation); this.characterMesh.visible = false; }
            else { this.playerPlaneMesh.visible = false; }
            if (this.isFPSMode) {
                if (this.cameraMode === CameraMode.FirstPerson) { this.camera.position.set(0, 3.3, 0.2); if (!this.ridingPlane) this.characterMesh.visible = false; }
                else { if (!this.ridingPlane) this.characterMesh.visible = true; this.zoomDistance = THREE.MathUtils.lerp(this.zoomDistance, this.targetZoomDistance, 0.1); const d = new THREE.Vector3(); this.camera.getWorldDirection(d); d.y=0; d.normalize(); this.camera.position.set(0,0,0).addScaledVector(d, -this.zoomDistance).add(new THREE.Vector3(0, this.zoomDistance*0.4, 0)); this.camera.lookAt(this.playerGroup.position.x, this.playerGroup.position.y+1.5, this.playerGroup.position.z); }
                if (this.shakeIntensity > 0) { this.camera.position.x += (Math.random()-0.5)*this.shakeIntensity; this.camera.position.y += (Math.random()-0.5)*this.shakeIntensity; this.shakeIntensity *= 0.9; if (this.shakeIntensity < 0.01) this.shakeIntensity = 0; }
            } else { if (this.characterMesh) this.characterMesh.visible = true; }
        }
        
        // MINIMAP UPDATE
        if (this.characterMesh) {
            this.minimapCamera.position.set(this.characterMesh.position.x, 5000, this.characterMesh.position.z);
        }

        if (this.characterMesh && !this.isInteriorMode && this.promptEl) {
            const ge = (window as any).__GAME_ENGINE__;
            const parcel = ge?.landManager.getParcelAt(this.characterMesh.position.x, this.characterMesh.position.z);
            
            if (parcel && !parcel.owner) {
                this.promptEl.style.display = 'block';
                this.promptEl.innerText = "[E] PURCHASE PARCEL ($5,000)";
            } else {
                let nearby = false; NeuralLandmarks.forEach(l => { if (this.characterMesh!.position.distanceTo(new THREE.Vector3(l.pos.x, 0, l.pos.z)) < 50) nearby = true; });
                if (!nearby) { const ents = this.renderQuery(world); for (let i=0; i<ents.length; i++) { const eid = ents[i]; if (this.characterMesh!.position.distanceTo(new THREE.Vector3(Position.x[eid], 0, Position.z[eid])) < 50) { nearby = true; break; } } }
                this.promptEl.style.display = nearby ? 'block' : 'none'; if (nearby) this.promptEl.innerText = "[E] ENTER BUILDING";
            }
        } else if (this.isInteriorMode && this.promptEl) {
            const t = this.playerController!.body.translation();
            const nearBed = new THREE.Vector3(t.x, t.y, t.z).distanceTo(new THREE.Vector3(-30, 1.5, -30)) < 15;
            this.promptEl.style.display = nearBed ? 'block' : 'none'; if (nearBed) this.promptEl.innerText = "[E] SLEEP (8H)";
        }
        if (this.isRaining && this.rainSystem) {
            this.rainSystem.visible = true; const pos = this.rainSystem.geometry.attributes.position.array as Float32Array; const vels = (this.rainSystem as any).velocities;
            for(let i=0; i<vels.length; i++) { pos[i*3+1] -= vels[i]*dt; if (pos[i*3+1] < 0) pos[i*3+1] = 400; }
            this.rainSystem.geometry.attributes.position.needsUpdate = true; this.rainSystem.position.copy(this.camera.position);
        } else if (this.rainSystem) this.rainSystem.visible = false;
        const el = Math.sin((this.timeOfDay / 24) * Math.PI * 2 - Math.PI/2) * 70;
        this.sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(180));
        this.sky.material.uniforms['sunPosition'].value.copy(this.sun);
        if (this.timeOfDay < 6 || this.timeOfDay > 18) { this.hemiLight.intensity = 0.2; this.dirLight.intensity = 0.1; this.ambientLight.intensity = 0.1; }
        else { this.hemiLight.intensity = 1.0; this.dirLight.intensity = 2.5; this.ambientLight.intensity = 0.5; }
        this.updateLabels();
        this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight); this.renderer.setScissorTest(false); this.renderer.clear(); this.renderer.render(this.scene, this.camera);
        this.renderer.setViewport(20, 20, 220, 160); // GTA Radar Position
        this.renderer.setScissor(20, 20, 220, 160);
        this.renderer.setScissorTest(true); this.renderer.render(this.scene, this.minimapCamera);
    }
    public dispose() { this.renderer.dispose(); }
}
