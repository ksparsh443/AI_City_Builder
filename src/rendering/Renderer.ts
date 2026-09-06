import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { IS_MOBILE } from '../util/Device';
import { MobileControls } from '../ui/MobileControls';
import { colourFor } from './MapLayers';
import { InteriorGuide } from '../ui/InteriorGuide';
import { takeLookDelta } from '../ui/TouchInput';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { defineQuery } from 'bitecs';
import { Position, Renderable, VisualSettings } from '../entities/Components';
import { BuildingType, BuildingConfigs, NeuralLandmarks } from '../buildings/BuildingTypes';
import { TextureBuilder } from './TextureBuilder';
import { BuildingBuilder } from './BuildingBuilder';
import { RoadBuilder } from './RoadBuilder';
import { HouseBuilder, HouseResult } from './HouseBuilder';
import { MarkerSystem, Marker } from './MarkerSystem';
import { InteriorBuilder } from './InteriorBuilder';
import { VehicleBuilder } from './VehicleBuilder';
import { CharacterBuilder } from './CharacterBuilder';
import { CitizenBuilder } from './CitizenBuilder';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PlayerController } from '../characters/player/PlayerController';
import { globalResources } from '../simulation/EconomySystem';
import { TerrainBuilder, RingSpec } from './TerrainBuilder';
import { WaterSystem } from './WaterSystem';
import { BoatSystem } from '../simulation/BoatSystem';
import { HeroSystem } from '../simulation/HeroSystem';
import { Superpowers } from '../characters/Superpowers';
import { AimSystem, AimTarget } from '../characters/AimSystem';
import { WorldMap, MapContext } from '../ui/WorldMap';
import { WORLD, isWater, terrainHeight } from '../world/WorldConfig';
import { WeatherSystem } from '../world/WeatherSystem';
import { buildInterior, isShop, InteriorKind, InteriorResult } from '../world/BuildingInterior';

/** Terrain rings: high detail at the coast, coarser out in the mountains. */
const COAST_RING: RingSpec = { inner: WORLD.BEACH_START - 120, outer: WORLD.COAST_END, around: 280, across: 26 };
const OFFSHORE_RING: RingSpec = { inner: WORLD.COAST_END, outer: WORLD.MOUNT_END, around: 288, across: 72 };
/** Same rings, coarsely resampled for Rapier trimesh colliders. */
const COAST_COLLIDER: RingSpec = { inner: WORLD.BEACH_START - 120, outer: WORLD.COAST_END, around: 96, across: 8 };
const MOUNT_COLLIDER: RingSpec = { inner: WORLD.MOUNT_START - 200, outer: WORLD.MOUNT_END, around: 128, across: 26 };

/**
 * The player's home block. Sits between the roads at x=0/125 and z=0/125, which
 * is inside the plot GameEngine already keeps clear of procedural towers.
 */
export const HOME_ORIGIN = { x: 62, z: 58 };

/** Traffic grid. Streets run every RoadBuilder.GRID units out to ROAD_RANGE. */
const ROAD_RANGE = 1750;
const ROAD_LINES = ROAD_RANGE / RoadBuilder.GRID;
/** Centre of the right-hand lane, measured from the street centreline. */
const LANE_OFFSET = 7.5;
/** Centre of the pavement, measured from the street centreline. */
const SIDEWALK_OFFSET = RoadBuilder.ROAD_HALF + RoadBuilder.WALK / 2;
// Phones cannot carry the desktop crowd. Every population figure below is
// scaled by the same factor so the city still reads as busy at ~40% density.
const DENSITY = IS_MOBILE ? 0.4 : 1;
const TRAFFIC_CARS = Math.round(260 * DENSITY);
const TRAFFIC_POLICE = Math.round(40 * DENSITY);
const CITIZENS = Math.round(600 * DENSITY);

export enum CameraMode { Mayor, FirstPerson, ThirdPerson }

export class Renderer {
    public scene = new THREE.Scene();
    public camera: THREE.PerspectiveCamera;
    public renderer!: THREE.WebGLRenderer;
    public orbitControls!: OrbitControls;
    public cameraMode = CameraMode.Mayor;

    // Mouse-look state (right-click drag, no pointer lock needed)
    private cameraYaw = 0;
    private cameraPitch = 0.3;
    private isRightDrag = false;
    private lastMouseX = 0;
    private lastMouseY = 0;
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
    public citizenMeshes: { mesh: THREE.InstancedMesh, gender: string, variant: number }[] = [];
    public citizenData: any[] = [];
    
    private particles: { mesh: THREE.Points, life: number }[] = [];
    private projectiles: { mesh: THREE.Mesh, body: any, life: number, type: string }[] = [];
    
    // Reticle visibility is owned by AimSystem; the legacy static #crosshair
    // element is hidden on startup and no longer referenced here.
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
    private currentInteriorType: BuildingType | null = null;
    /** Interiors are parked far above the city so they never clip it. */
    private static readonly INTERIOR_Y = 2000;
    private currentInterior: InteriorResult | null = null;
    private interiorBodies: any[] = [];
    /** Exterior objects hidden while indoors, so they can be put back on exit. */
    private hiddenExterior: THREE.Object3D[] = [];
    /** Scene state saved on entering an interior. */
    private savedFog: THREE.FogBase | null = null;
    private savedBackground: THREE.Color | THREE.Texture | null = null;
    /** Latest sky bake, re-applied when stepping back outside. */
    private envTexture: THREE.Texture | null = null;
    /** Cars queued to cook off from a nearby blast. */
    private pendingBlasts: { v: any; t: number }[] = [];
    /** Enterable street-level businesses. */
    public shops: { pos: THREE.Vector3; kind: InteriorKind; name: string }[] = [];
    
    private shakeIntensity = 0;
    private muzzleFlash!: THREE.PointLight;
    
    public timeOfDay = 12;
    public fps = 0;
    public viceMode = false; // warm Vice-City sunset tint, layered on the cycle
    /** Game hours per real second. 0.02 ≈ a 20-minute day. */
    public timeScale = 0.02;
    private stars!: THREE.Points;
    /** Kept for the UI and NPC barks; the real state lives in WeatherSystem. */
    public get isRaining(): boolean { return this.weather?.isWet ?? false; }
    private frames = 0;
    private prevTime = 0;
    
    private zoomDistance = 15;
    private targetZoomDistance = 15;
    /** On-screen pad, only constructed on touch devices. */
    public mobile: MobileControls | null = null;
    /** "What can I do in here" panel, shown on entering any interior. */
    private interiorGuide = new InteriorGuide();
    private padCheckTimer = 0;
    private padVisible = false;
    private labelPool: HTMLElement[] = [];
    
    public renderQuery = defineQuery([Position, Renderable]);
    
    private currentTrack = 1;
    private radioAudio: HTMLAudioElement | null = null;
    private playerPlaneMesh!: THREE.Mesh;
    public playerCarMesh!: THREE.Mesh;
    private minimapCtx: CanvasRenderingContext2D | null = null;
    private minimapFrame = 0;
    private streetLampMesh!: THREE.InstancedMesh;
    private streetLampLights: THREE.PointLight[] = [];

    // Post-processing
    private composer!: EffectComposer;
    private bloomPass: UnrealBloomPass | null = null;

    // Vehicle headlights
    private headlightL!: THREE.SpotLight;
    private headlightR!: THREE.SpotLight;

    // Ground material ref (for wet-road effect)
    /** Public so WeatherSystem can apply the wet-road grade to it. */
    public groundMaterial!: THREE.MeshStandardMaterial;

    // Wanted level (0–5 stars)
    public wantedLevel = 0;
    private wantedDecayTimer = 0;
    private wantedEl: HTMLElement | null = null;

    // Cyber trees
    private treeMesh!: THREE.InstancedMesh;

    // Traffic signals
    private signalMesh!: THREE.InstancedMesh;
    private signalMat!: THREE.MeshStandardMaterial;
    private trafficGreen = true;
    private trafficTimer = 0;

    // NPC speech bubbles
    private bubbleLayer: HTMLElement | null = null;
    private bubbles: { el: HTMLElement, world: THREE.Vector3, life: number, max: number }[] = [];
    private ambientBarkTimer = 3;

    // ── Island world: terrain, sea, boats, capes ──────────────────────
    public water!: WaterSystem;
    public boats!: BoatSystem;
    public heroes!: HeroSystem;
    public powers!: Superpowers;
    public aim!: AimSystem;
    public worldMap = new WorldMap('citymap-canvas');
    /** Index into BoatSystem of the hull being driven, or -1 on foot. */
    public ridingBoatId = -1;
    /** True while the player is in open water — PlayerMovement swims instead. */
    public isSwimming = false;
    /** Live wave height under the player, used for buoyancy. */
    public swimSurfaceY = WORLD.SEA_LEVEL;
    /** Hero suit chosen in character creation (index into SUIT_PRESETS). */
    public suitIndex = 0;
    public weather!: WeatherSystem;

    // ── GTA-style entry markers and the player's home ─────────────────
    /** Yellow ground markers: the only places the world can be entered. */
    public markers!: MarkerSystem;
    /** The player's house, garage and driveway. */
    public house!: HouseResult;
    /** House wall colliders, created once the physics world exists. */
    private houseColliders: { pos: [number, number, number]; half: [number, number, number] }[] = [];
    /** Neon district glows — night-only, so they stop washing out daylight. */
    private neonGlows: { light: THREE.PointLight; base: number }[] = [];
    /** 0 = midnight, 1 = full daylight. Read by WeatherSystem for its fog grade. */
    public daylight = 1;
    /** Sky-derived environment map: what makes metal and glass read as real. */
    private pmrem!: THREE.PMREMGenerator;
    /** A scene holding nothing but a copy of the sky, used to bake the env map. */
    private envScene = new THREE.Scene();
    private envSky!: Sky;
    private envTarget: THREE.WebGLRenderTarget | null = null;
    private envRefreshTimer = 0;
    /** Physics accumulator, so the sim runs at a fixed rate regardless of FPS. */
    private physicsAccumulator = 0;
    private static readonly PHYSICS_STEP = 1 / 60;

    /** Distant-skyline materials, lit by the day/night cycle. */
    private skylineMats: THREE.MeshStandardMaterial[] = [];
    private terrainMeshes: THREE.Mesh[] = [];
    private baseFog: THREE.FogBase | null = null;
    private wasSubmerged = false;
    /** Vice City radio dial, cycled by T. */
    private static readonly STATIONS = ['WAVE 103 · SYNTH', 'FLASH FM · POP', 'EMOTION 98.3 · BALLADS', 'FEVER 105 · FUNK'];

    constructor(canvasId: string) {
        const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
        this.promptEl = document.getElementById('interaction-prompt');
        
        this.scene.background = new THREE.Color(0x000005);
        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200000);
        this.camera.position.set(400, 600, 400);
        this.camera.lookAt(0, 0, 0);
        
        this.playerGroup.add(this.camera);
        this.scene.add(this.playerGroup);
        
        // Phones are fill-rate bound long before they are triangle bound, so the
        // mobile budget spends its savings on resolution and shadow filtering
        // rather than on cutting geometry.
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: !IS_MOBILE,
            logarithmicDepthBuffer: true,
            powerPreference: IS_MOBILE ? 'low-power' : 'high-performance',
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_MOBILE ? 1.5 : 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = IS_MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        // Daylight exposure. The cycle drives this every frame; 1.5 as a start
        // value blew the midday frame out before updateSky() had run once.
        this.renderer.toneMappingExposure = 0.95;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        
        this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
        this.orbitControls.enableDamping = true;
        this.orbitControls.dampingFactor = 0.08;
        this.orbitControls.screenSpacePanning = false;
        this.orbitControls.minDistance = 50;
        this.orbitControls.maxDistance = 8000;
        this.orbitControls.maxPolarAngle = Math.PI * 0.48; // Don't go below ground
        this.orbitControls.target.set(0, 0, 0);
        this.orbitControls.update();
        
        // --- STAR FIELD (Git City Style) ---
        const starGeo = new THREE.BufferGeometry();
        const starCount = 10000;
        const starPos = new Float32Array(starCount * 3);
        for(let i=0; i<starCount; i++) {
            const r = 50000 + Math.random() * 50000;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            starPos[i*3] = r * Math.sin(phi) * Math.cos(theta);
            starPos[i*3+1] = r * Math.sin(phi) * Math.sin(theta);
            starPos[i*3+2] = r * Math.cos(phi);
        }
        starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
        // Kept as a field so updateSky() can fade it out during the day.
        const starMat = new THREE.PointsMaterial({
            color: 0xffffff, size: 50, sizeAttenuation: true,
            transparent: true, opacity: 0, depthWrite: false, fog: false,
        });
        this.stars = new THREE.Points(starGeo, starMat);
        this.stars.frustumCulled = false;
        this.scene.add(this.stars);
        
        // GTA RADAR STYLE CAMERA
        this.minimapCamera = new THREE.OrthographicCamera(-1200, 1200, 900, -900, 1, 10000);
        this.minimapCamera.position.set(0, 5000, 0);
        this.minimapCamera.lookAt(0, 0, 0);
        this.minimapCamera.layers.enable(1); // Enable minimap layer
        
        this.ambientLight = new THREE.AmbientLight(0x8fa6c0, 0.25);
        this.scene.add(this.ambientLight);
        this.hemiLight = new THREE.HemisphereLight(0x9fc4e8, 0x4a4438, 0.7);
        this.scene.add(this.hemiLight);
        this.dirLight = new THREE.DirectionalLight(0xffeedd, 3.0);
        this.dirLight.position.set(2000, 4000, 2000);
        this.dirLight.castShadow = true;
        this.dirLight.shadow.mapSize.width = 2048;
        this.dirLight.shadow.mapSize.height = 2048;
        // A ±3000 shadow frustum spread 2048 texels over 6km, so shadows were
        // ~3m per texel — effectively invisible. This box is tight and follows
        // the player, which is what actually makes shadows read on the street.
        this.dirLight.shadow.camera.near = 10;
        this.dirLight.shadow.camera.far = 1400;
        this.dirLight.shadow.camera.left = -260;
        this.dirLight.shadow.camera.right = 260;
        this.dirLight.shadow.camera.top = 260;
        this.dirLight.shadow.camera.bottom = -260;
        this.dirLight.shadow.bias = -0.0004;
        this.dirLight.shadow.normalBias = 0.6;
        this.scene.add(this.dirLight);
        // Neon district glows. These are a *night* effect: left burning through
        // the day they tinted the whole city blue and pink, which is most of why
        // daylight never read as daylight. updateSky() fades them with the sun.
        ([[0x0044ff, -800, -800, 2.4], [0xff0088, 800, 800, 2.4], [0x00ffaa, 0, -1500, 1.8]] as const)
            .forEach(([colour, x, z, base]) => {
                const light = new THREE.PointLight(colour, 0, 3000, 1.5);
                light.position.set(x, 50, z);
                this.scene.add(light);
                this.neonGlows.push({ light, base });
            });
        
        this.sky = new Sky();
        this.sky.scale.setScalar(150000);
        this.scene.add(this.sky);

        // Image-based lighting from the sky itself. Without an environment map
        // every metal and glass surface in the city fell back to flat grey,
        // which is the single biggest reason the daytime frame looked fake.
        this.pmrem = new THREE.PMREMGenerator(this.renderer);
        this.pmrem.compileEquirectangularShader();
        this.envSky = new Sky();
        this.envSky.scale.setScalar(150000);
        this.envScene.add(this.envSky);
        this.refreshEnvironment();


        // Markers must exist before anything that registers a door: the
        // shopfronts inside setupEnvironment() and the house below both add to
        // them as they are built.
        this.markers = new MarkerSystem(this.scene);

        this.setupEnvironment();
        this.setupRoads();
        this.setupTraffic();
        this.setupHomeBase();
        this.setupCitizens();
        this.setupFlights();
        this.initInstancedMeshes();
        this.setupInterior();
        this.setupStreetLamps();
        this.setupInput();

        // Touch devices get an on-screen pad; desktop is left exactly as it was.
        if (IS_MOBILE) this.mobile = new MobileControls(canvas);
        this.setupLabels();
        this.setupSpeechBubbles();

        // Boats need the sea; heroes and powers need the camera and the crowd,
        // so all three are built after the world above them exists.
        this.boats = new BoatSystem(this.scene, this.water);
        this.heroes = new HeroSystem(this.scene, this.camera,
            (msg) => (window as any).__GAME_UI__?.logFeed(msg));
        this.powers = new Superpowers(this);
        this.aim = new AimSystem(this);
        // Needs groundMaterial and the three lights, so it comes after
        // setupEnvironment() and the light rig above.
        this.weather = new WeatherSystem(this);

        // Start mid-morning with the cycle running. Vice mode is now a tint you
        // can switch on with K, not a permanent lock on the sun.
        this.viceMode = false;
        this.timeOfDay = 9.5;

        this.muzzleFlash = new THREE.PointLight(0x00ffff, 0, 15);
        this.scene.add(this.muzzleFlash);

        // ── Bloom post-processing ─────────────────────────────────────
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        // Bloom is the single most expensive pass here; phones render straight
        // through the composer without it.
        if (!IS_MOBILE) this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.4,   // strength — subtle glow
            0.3,   // radius
            0.85   // threshold — only very bright emissives/lights bloom
        );
        if (this.bloomPass) this.composer.addPass(this.bloomPass);

        // ── Vehicle headlights ────────────────────────────────────────
        this.headlightL = new THREE.SpotLight(0xffffff, 0, 150, Math.PI / 10, 0.35, 1.2);
        this.headlightR = new THREE.SpotLight(0xffffff, 0, 150, Math.PI / 10, 0.35, 1.2);
        this.scene.add(this.headlightL, this.headlightL.target, this.headlightR, this.headlightR.target);

        // ── Wanted-level HUD ──────────────────────────────────────────
        this.wantedEl = document.createElement('div');
        Object.assign(this.wantedEl.style, {
            position: 'fixed', top: '14px', right: '14px', zIndex: '3000',
            fontSize: '22px', letterSpacing: '3px', pointerEvents: 'none',
            textShadow: '0 0 8px #ff3300', display: 'none'
        });
        document.body.appendChild(this.wantedEl);
        
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.composer?.setSize(window.innerWidth, window.innerHeight);
            this.bloomPass?.setSize(window.innerWidth, window.innerHeight);
        });
        
        window.addEventListener('wheel', (e) => {
            this.zoomBy(e.deltaY * 0.01);
        });

        // Pointer-lock mouse look — click canvas to capture, Escape to release
        canvas.addEventListener('click', () => {
            if (this.isFPSMode && document.pointerLockElement !== canvas) canvas.requestPointerLock();
        });
        document.addEventListener('pointerlockchange', () => {
            const locked = document.pointerLockElement === canvas;
            const cur = document.getElementById('game-cursor');
            if (cur) cur.style.display = locked ? 'none' : 'block';
            this.aim?.setVisible(locked);
            if (!locked) this.aim?.setAds(false);
        });
        document.addEventListener('mousemove', (e) => {
            if (!this.isFPSMode || document.pointerLockElement !== canvas) return;
            // Pitch runs nearly pole to pole so you can aim at the heroes
            // overhead and down off the pier, in both camera modes.
            this.applyLook(e.movementX, e.movementY);
        });

        canvas.addEventListener('mousedown', (e) => {
            if (!this.isFPSMode) return;
            const locked = document.pointerLockElement === canvas;
            if (e.button === 2) {
                // Locked: right mouse sights the weapon. Unlocked: it is the
                // fallback look-drag, which is the only way to turn without lock.
                if (locked) this.aim.setAds(true);
                else { this.isRightDrag = true; this.lastMouseX = e.clientX; this.lastMouseY = e.clientY; }
            } else if (e.button === 0 && locked) {
                this.aim.isFiring = true;
            }
        });
        window.addEventListener('mouseup', (e) => {
            if (e.button === 2) { this.isRightDrag = false; this.aim?.setAds(false); }
            else if (e.button === 0) { if (this.aim) this.aim.isFiring = false; }
        });
        window.addEventListener('mousemove', (e) => {
            if (!this.isRightDrag || !this.isFPSMode || document.pointerLockElement === canvas) return;
            this.cameraYaw  -= (e.clientX - this.lastMouseX) * 0.004;
            this.cameraPitch = Math.max(-1.35, Math.min(1.35, this.cameraPitch + (e.clientY - this.lastMouseY) * 0.004));
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
        });
        document.addEventListener('contextmenu', (e) => { if (this.isFPSMode) e.preventDefault(); });
    }

    // ── PowerHost surface (see characters/Superpowers.ts) ─────────────
    // Small public wrappers so Superpowers can drive effects without importing
    // Renderer, which would create an import cycle.

    public explodeAt(pos: THREE.Vector3) {
        this.createExplosionFX(pos);
        // Costumed NPCs are caught in the blast too.
        this.heroes?.damageArea(pos, 45, 90);
    }

    /**
     * Blow a vehicle up properly.
     *
     * The fireball kills the crowd around it, chains to nearby cars on a short
     * fuse, catches capes, and hurts the player. Previously a destroyed car
     * just played a particle effect and harmed nothing, which made firefights
     * in traffic feel weightless.
     */
    public detonateVehicle(v: any, blamePlayer = true) {
        if (v.isDead) return;
        v.isDead = true;
        this.createExplosionFX(v.pos);
        this.playSfx('explosion');

        const centre = v.pos.clone();
        const RADIUS = 26;

        // Bystanders
        let casualties = 0;
        for (const c of this.citizenData) {
            if (c.isDead) continue;
            const d = c.pos.distanceTo(centre);
            if (d > RADIUS) continue;
            const falloff = 1 - d / RADIUS;
            c.health -= 140 * falloff;
            // Thrown clear of the blast
            c.pos.addScaledVector(c.pos.clone().sub(centre).setY(0).normalize(), 10 * falloff);
            if (c.health <= 0) { c.isDead = true; c.deathTimer = 0; casualties++; }
        }

        // Chain reaction — neighbouring cars cook off a moment later
        for (const other of this.vehicleData) {
            if (other === v || other.isDead) continue;
            const d = other.pos.distanceTo(centre);
            if (d > RADIUS * 1.3) continue;
            const falloff = 1 - d / (RADIUS * 1.3);
            other.health -= 130 * falloff;
            other.vel.addScaledVector(other.pos.clone().sub(centre).setY(0).normalize(), 40 * falloff);
            if (other.health <= 0) {
                this.pendingBlasts.push({ v: other, t: 0.18 + Math.random() * 0.5 });
            }
        }

        this.heroes?.damageArea(centre, RADIUS, 120);

        // The player is not immune to their own fireball.
        if (this.characterMesh && !this.powers?.isInvulnerable) {
            const d = this.characterMesh.position.distanceTo(centre);
            if (d < RADIUS) {
                const falloff = 1 - d / RADIUS;
                this.playerHealth -= 45 * falloff;
                const kick = this.characterMesh.position.clone().sub(centre).setY(0).normalize();
                this.playerController?.body.setLinvel(
                    { x: kick.x * 28 * falloff, y: 12 * falloff, z: kick.z * 28 * falloff }, true);
                if (this.playerHealth <= 0) {
                    this.playerHealth = 100;
                    this.playerController?.setPosition(new THREE.Vector3(WORLD.SPAWN.x, 4, WORLD.SPAWN.z));
                    this.log('<span style="color:#ff6b6b;">YOU WERE CAUGHT IN THE BLAST.</span>');
                }
            }
        }

        if (blamePlayer) {
            this.wantedLevel = Math.min(5, this.wantedLevel + (casualties > 0 ? 1.5 : 0.8));
            this.wantedDecayTimer = 0;
        }
        if (casualties > 0) {
            this.log(`<span style="color:#ff9b6b;">💥 VEHICLE DETONATION — ${casualties} CASUALT${casualties === 1 ? 'Y' : 'IES'}</span>`);
        }
    }

    /** Small wrapper so audio never throws if the UI is not up yet. */
    private playSfx(kind: string) {
        (window as any).__GAME_UI__?.playSFX(kind);
    }

    /** Hit marker plus a floating damage number, routed through the reticle. */
    public onDamage(pos: THREE.Vector3, amount: number, kill: boolean) {
        this.aim?.registerHit(kill);
        this.aim?.showDamage(pos, amount, kill);
    }

    public damageHeroes(centre: THREE.Vector3, radius: number, amount: number) {
        return this.heroes?.damageArea(centre, radius, amount) ?? { hits: 0, kills: 0 };
    }

    public blowUpVehicle(v: any) {
        this.detonateVehicle(v);
    }

    public shake(amount: number) {
        this.shakeIntensity = Math.max(this.shakeIntensity, amount);
    }

    public notify(msg: string, isError = false) {
        (window as any).__GAME_UI__?.showNotification(msg, isError);
    }

    public log(msg: string) {
        (window as any).__GAME_UI__?.logFeed(msg);
    }

    // ── AimHost surface (see characters/AimSystem.ts) ─────────────────

    /**
     * Everything the reticle can lock onto. Only nearby entities are offered:
     * the aim cone is narrow, so scanning the whole city every frame would be
     * wasted work.
     */
    public collectTargets(out: AimTarget[]) {
        const eye = this.camera.getWorldPosition(new THREE.Vector3());
        const RANGE_SQ = 340 * 340;

        for (const c of this.citizenData) {
            if (c.isDead) continue;
            if (c.pos.distanceToSquared(eye) > RANGE_SQ) continue;
            out.push({ pos: c.pos, kind: 'citizen', label: 'CIVILIAN' });
        }
        for (const v of this.vehicleData) {
            if (v.isDead) continue;
            if (v.pos.distanceToSquared(eye) > RANGE_SQ) continue;
            out.push({ pos: v.pos, kind: 'vehicle', label: v.isPolice ? 'POLICE UNIT' : 'VEHICLE' });
        }
        this.heroes?.forEachTarget((pos, villain, name) => {
            if (pos.distanceToSquared(eye) > RANGE_SQ) return;
            out.push({ pos, kind: villain ? 'villain' : 'hero', label: name.toUpperCase() });
        });
    }

    /**
     * Teleport to the waypoint dropped on the world map. Lands the player on
     * whatever is actually there — sand, mountainside, or the sea surface, in
     * which case they arrive swimming.
     */
    public fastTravelToWaypoint(): boolean {
        const wp = this.worldMap.waypoint;
        if (!wp) {
            this.notify('SET A WAYPOINT ON THE MAP FIRST', true);
            return false;
        }
        if (!this.playerController) {
            this.notify('DEPLOY YOUR CHARACTER FIRST', true);
            return false;
        }

        // Leave any vehicle behind, or the ride keeps dragging us back.
        if (this.ridingBoatId >= 0) { this.boats.disembark(); this.ridingBoatId = -1; }
        this.ridingCarId = -1;
        this.ridingPlane = false;

        const ground = terrainHeight(wp.x, wp.z);
        const overWater = isWater(wp.x, wp.z);
        const y = overWater ? this.water.getWaveHeight(wp.x, wp.z) + 1 : Math.max(ground, 0) + 3;

        this.playerController.setPosition(new THREE.Vector3(wp.x, y, wp.z));
        this.worldMap.close();
        this.notify(`✈ TRAVELLED — ${Math.round(wp.x)}, ${Math.round(wp.z)}`);
        this.log(overWater
            ? 'ARRIVED OFFSHORE. PRESS B NEAR A BOAT, OR SWIM.'
            : `ARRIVED. GROUND ELEVATION ${Math.round(ground)}m.`);
        return true;
    }

    public switchWeapon(idx: number) {
        this.currentWeaponIndex = idx;
        this.aim?.setWeapon(idx);
        if (!this.characterMesh) return;
        const weapons = this.characterMesh.getObjectByName("weapons");
        if (weapons) { weapons.children.forEach((w, i) => w.visible = (i === idx)); }
        const names = ["PISTOL", "SMG", "PLASMA BLASTER", "ROCKET LAUNCHER", "FISTS"];
        (window as any).__GAME_UI__?.setWeapon(names[idx] ?? "FISTS");
        (window as any).__GAME_UI__?.logFeed(`EQUIPPED: ${names[idx] ?? "FISTS"}`);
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

    /**
     * Board or leave a boat. On foot it grabs the nearest hull within range;
     * stepping off drops the player onto the deck they were standing on.
     */
    public toggleBoat() {
        if (this.ridingBoatId >= 0) {
            this.boats.disembark();
            this.ridingBoatId = -1;
            // The speedometer borrows the weapon label while sailing, so put
            // the real weapon name back when stepping off.
            this.switchWeapon(this.currentWeaponIndex);
            this.log('STEPPED OFF THE BOAT.');
            this.notify('⚓ DISEMBARKED');
            return;
        }
        const pos = this.characterMesh?.position;
        if (!pos) return;
        const label = this.boats.board(pos);
        if (!label) {
            this.notify('NO BOAT NEARBY — SWIM CLOSER', true);
            return;
        }
        this.ridingBoatId = this.boats.playerBoat;
        this.log(`BOARDED: ${label.toUpperCase()} — WASD TO SAIL, SHIFT TO BOOST.`);
        this.notify(`🚤 ${label.toUpperCase()}`);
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
            this.radioAudio.play().catch(() => this.log("RADIO: no audio file for this track."));
            this.log(`📻 ${this.stationName()}`);
            this.notify(`📻 ${this.stationName()}`);
        } else {
            this.radioAudio.pause();
            this.log("RADIO: OFF");
        }
    }

    /** Station on the dial for the current track. */
    private stationName(): string {
        return Renderer.STATIONS[(this.currentTrack - 1) % Renderer.STATIONS.length];
    }

    public skipTrack() {
        this.currentTrack = this.currentTrack === 1 ? 2 : 1;
        if (this.radioAudio) {
            this.radioAudio.src = `music/track${this.currentTrack}.mp3`;
            this.radioAudio.play().catch(() => this.log("RADIO: no audio file for this track."));
        }
        this.log(`📻 ${this.stationName()}`);
        this.notify(`📻 ${this.stationName()}`);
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

    /** White spray thrown up where the player breaks the surface. */
    private createSplashFX(pos: THREE.Vector3) {
        const count = 34;
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(count * 3);
        const vels: THREE.Vector3[] = [];
        for (let i = 0; i < count; i++) {
            positions[i * 3] = pos.x; positions[i * 3 + 1] = pos.y; positions[i * 3 + 2] = pos.z;
            const a = Math.random() * Math.PI * 2;
            const r = 1.5 + Math.random() * 4.5;
            vels.push(new THREE.Vector3(Math.cos(a) * r, 5 + Math.random() * 7, Math.sin(a) * r));
        }
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const points = new THREE.Points(geo, new THREE.PointsMaterial({
            color: 0xcfeeff, size: 0.55, transparent: true, opacity: 0.9,
            blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        this.scene.add(points);
        this.particles.push({ mesh: points, life: 0.9 });
        (points as any).velocities = vels;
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

    private spawnProjectile(type: 'plasma' | 'rocket' | 'bullet') {
        if (!this.physics) return;
        // Weapon spread, reticle bloom and aim assist are all folded in here.
        const dir = this.aim.aimDirection();
        const startPos = this.camera.getWorldPosition(new THREE.Vector3()).add(dir.clone().multiplyScalar(2));
        let geo: THREE.BufferGeometry;
        let color: number;
        if (type === 'plasma') { geo = new THREE.SphereGeometry(0.1); color = 0x00ffff; }
        else if (type === 'rocket') { geo = new THREE.CylinderGeometry(0.1, 0.1, 0.5); color = 0xffaa00; }
        else { geo = new THREE.CylinderGeometry(0.03, 0.03, 0.5); color = 0xffee88; } // bullet tracer
        const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.5 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(startPos);
        if (type === 'rocket' || type === 'bullet') mesh.rotation.x = Math.PI/2;
        this.scene.add(mesh);
        const bodyDesc = this.physics.RAPIER.RigidBodyDesc.dynamic().setTranslation(startPos.x, startPos.y, startPos.z);
        const body = this.physics.world.createRigidBody(bodyDesc);
        const colliderDesc = this.physics.RAPIER.ColliderDesc.ball(0.1);
        this.physics.world.createCollider(colliderDesc, body);
        const speed = type === 'plasma' ? 120 : type === 'bullet' ? 200 : 60;
        body.setLinvel({ x: dir.x * speed, y: dir.y * speed, z: dir.z * speed }, true);
        this.projectiles.push({ mesh, body, life: type === 'bullet' ? 2.0 : 3.0, type });
    }

    public async initPhysics() {
        this.physics = await PhysicsWorld.init();
        const R = this.physics.RAPIER;

        // The city plate is solid ground; beyond it the player falls into the
        // sea (and swims) or climbs the terrain trimeshes below.
        const groundBody = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed());
        this.physics.world.createCollider(
            R.ColliderDesc.cuboid(WORLD.BEACH_START + 40, 0.1, WORLD.BEACH_START + 40), groundBody);

        // Beach and mountains, resampled coarsely — enough to stand and climb on
        // without paying for the full visual mesh in the physics broadphase.
        [COAST_COLLIDER, MOUNT_COLLIDER].forEach(spec => {
            const { vertices, indices } = TerrainBuilder.createColliderData(spec);
            const body = this.physics!.world.createRigidBody(R.RigidBodyDesc.fixed());
            this.physics!.world.createCollider(R.ColliderDesc.trimesh(vertices, indices), body);
        });
        // The player's house is solid: its walls were built before physics
        // existed, so their colliders are registered here.
        this.houseColliders.forEach(c => {
            const body = this.physics!.world.createRigidBody(
                R.RigidBodyDesc.fixed().setTranslation(c.pos[0], c.pos[1], c.pos[2]));
            this.physics!.world.createCollider(
                R.ColliderDesc.cuboid(c.half[0], c.half[1], c.half[2]), body);
        });

        // Interiors build their own colliders when entered — floors, stairs,
        // walls and shop fit-outs all differ per building, so a single fixed
        // room here cannot serve them.
        // Fog is left alone here: setupEnvironment() established the daylight
        // haze and WeatherSystem grades it from there. Resetting it to a near
        // black exp2 at this point was overwriting that every single boot.
    }

    private setupLabels() {
        const c = document.createElement('div');
        c.id = 'landmark-labels';
        Object.assign(c.style, { position: 'absolute', top: '0', left: '0', width: '100%', height: '100%', pointerEvents: 'none', overflow: 'hidden', fontFamily: "'Silkscreen', monospace" });
        document.body.appendChild(c);
        for(let i=0; i<20; i++) {
            const el = document.createElement('div');
            Object.assign(el.style, { 
                position: 'absolute', 
                display: 'none', 
                color: '#fff', 
                background: 'rgba(0,0,0,0.9)', 
                padding: '4px 8px', 
                fontSize: '10px', 
                fontWeight: 'bold', 
                border: '2px solid #00ffff', 
                boxShadow: '0 0 5px rgba(0,255,255,0.5)',
                imageRendering: 'pixelated'
            });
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

    // ── NPC speech bubbles + ambient dialogue ─────────────────────────
    private static readonly BARKS = {
        ambient: [
            "Another day in Neural City.", "These AI towers keep getting taller!",
            "Heard the Singularity Nexus prints money.", "Traffic's brutal today.",
            "Nice suit, Architect.", "My data plan ran out again…",
            "The compute grid is humming.", "Tokens are up 3% this hour!",
            "Anyone seen my drone?", "Love the neon at night.",
            "Is that a new model downtown?", "Coffee then code, that's the way.",
        ],
        rain: ["Ugh, rain again.", "Forgot my umbrella…", "Wet circuits, careful out there.", "Cozy weather for training models."],
        wanted: ["Whoa, that one's armed!", "Run! It's the Architect gone rogue!", "Call the cyber-police!", "Get down!"],
        night: ["City never sleeps.", "Late shift at the data center.", "Stars are out tonight.", "Neon dreams…"],
    };

    private setupSpeechBubbles() {
        const layer = document.createElement('div');
        layer.id = 'speech-layer';
        Object.assign(layer.style, {
            position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden', zIndex: '1500',
        });
        document.body.appendChild(layer);
        this.bubbleLayer = layer;
    }

    public sayAt(world: THREE.Vector3, text: string, color = '#ffffff') {
        if (!this.bubbleLayer || this.bubbles.length > 12) return;
        const el = document.createElement('div');
        Object.assign(el.style, {
            position: 'absolute', transform: 'translate(-50%,-100%)',
            background: 'rgba(8,12,20,0.88)', color, border: `1px solid ${color}`,
            borderRadius: '12px', padding: '5px 10px', fontSize: '12px', fontFamily: 'monospace',
            whiteSpace: 'nowrap', boxShadow: '0 2px 12px rgba(0,0,0,0.6)', opacity: '0',
            transition: 'opacity 0.2s',
        });
        el.textContent = text;
        this.bubbleLayer.appendChild(el);
        requestAnimationFrame(() => { el.style.opacity = '1'; });
        this.bubbles.push({ el, world: world.clone(), life: 3.5, max: 3.5 });
    }

    private pickBark(): string {
        const B = Renderer.BARKS;
        if (this.wantedLevel >= 2 && Math.random() < 0.7) return B.wanted[Math.floor(Math.random() * B.wanted.length)];
        if (this.isRaining && Math.random() < 0.5) return B.rain[Math.floor(Math.random() * B.rain.length)];
        const night = this.timeOfDay < 6 || this.timeOfDay > 20;
        if (night && Math.random() < 0.4) return B.night[Math.floor(Math.random() * B.night.length)];
        return B.ambient[Math.floor(Math.random() * B.ambient.length)];
    }

    private updateSpeechBubbles(dt: number) {
        // Project active bubbles to screen
        for (let i = this.bubbles.length - 1; i >= 0; i--) {
            const b = this.bubbles[i];
            b.life -= dt;
            const v = b.world.clone().project(this.camera);
            const behind = v.z > 1;
            if (b.life <= 0 || behind) {
                if (b.life <= 0) { b.el.remove(); this.bubbles.splice(i, 1); continue; }
                b.el.style.display = 'none'; continue;
            }
            b.el.style.display = 'block';
            b.el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
            b.el.style.top = `${(v.y * -0.5 + 0.5) * window.innerHeight}px`;
            if (b.life < 0.5) b.el.style.opacity = String(Math.max(0, b.life / 0.5));
        }
        // Ambient barks from nearby citizens
        if (!this.isFPSMode || this.isInteriorMode || !this.characterMesh) return;
        this.ambientBarkTimer -= dt;
        if (this.ambientBarkTimer > 0) return;
        this.ambientBarkTimer = 1.8 + Math.random() * 2.5;
        const pPos = this.characterMesh.position;
        const near = this.citizenData.filter(c => !c.isDead && c.pos.distanceTo(pPos) < 130);
        if (!near.length) return;
        const c = near[Math.floor(Math.random() * near.length)];
        const color = this.wantedLevel >= 2 ? '#ff6b6b' : '#bfe9ff';
        this.sayAt(new THREE.Vector3(c.pos.x, 2.6, c.pos.z), this.pickBark(), color);
    }

    private setupInterior() {
        // Positioned high above the city so it never clips exterior geometry
        this.interiorGroup.position.set(0, 2000, 0);
        this.interiorGroup.visible = false;
        this.scene.add(this.interiorGroup);
    }

    /**
     * Seal the interior off from the world.
     *
     * Interiors are parked 2,000 units above the city, which kept them clear of
     * the buildings but left the entire island, sea and sky in plain view out
     * past the walls. Going inside now hides every exterior object, drops the
     * fog and the sky reflection, and lights the room from its own lamps — so a
     * room reads as a room, not as a floating platform over the bay.
     */
    private setExteriorVisible(visible: boolean) {
        if (!visible) {
            this.hiddenExterior = [];
            for (const o of this.scene.children) {
                if (o === this.interiorGroup || o === this.playerGroup || o === this.characterMesh) continue;
                if (!o.visible) continue;
                o.visible = false;
                this.hiddenExterior.push(o);
            }
            this.savedFog = this.scene.fog;
            this.savedBackground = this.scene.background as THREE.Color | THREE.Texture | null;
            this.scene.fog = null;
            this.scene.background = new THREE.Color(0x05060a);
            this.scene.environment = null;
        } else {
            this.hiddenExterior.forEach(o => { o.visible = true; });
            this.hiddenExterior = [];
            this.scene.fog = this.savedFog;
            this.scene.background = this.savedBackground;
            this.scene.environment = this.envTexture;
            this.savedFog = null;
            this.savedBackground = null;
        }
    }

    /**
     * Lamps for the room being entered.
     *
     * Interiors carry no lights of their own and the exterior rig is switched
     * off indoors, so without these every room is pitch black. One warm fill per
     * floor plus a soft ambient, parented to interiorGroup so clearInterior()
     * disposes of them along with everything else.
     */
    private addInteriorLights(built: InteriorResult) {
        const ambient = new THREE.AmbientLight(0xffe7c4, 0.55);
        this.interiorGroup.add(ambient);

        built.floorHeights.forEach(y => {
            ([[0, 0], [-34, 0], [30, -14]] as const).forEach(([x, z], i) => {
                const lamp = new THREE.PointLight(0xffe0b0, i === 0 ? 55 : 28, 130, 2);
                lamp.position.set(x, y + 10, z);
                this.interiorGroup.add(lamp);
            });
        });
    }

    /**
     * Build the interior for a given business and wire up its physics.
     *
     * Colliders are created on entry and destroyed on exit, because floors,
     * stair ramps and shop fit-outs differ per building — there is no single
     * room shape that would work for all of them.
     */
    private loadInterior(kind: InteriorKind, floors: number) {
        this.clearInterior();

        const built = buildInterior(kind, floors);
        this.currentInterior = built;
        built.group.children.slice().forEach(c => {
            built.group.remove(c);
            this.interiorGroup.add(c);
        });
        this.addInteriorLights(built);

        // Physics bodies, offset up to the interior's parking altitude.
        if (this.physics) {
            const R = this.physics.RAPIER;
            for (const c of built.colliders) {
                const desc = R.RigidBodyDesc.fixed()
                    .setTranslation(c.pos[0], c.pos[1] + Renderer.INTERIOR_Y, c.pos[2]);
                if (c.rotX) {
                    // Sloped ramp: quaternion for a rotation about X only.
                    const h = c.rotX / 2;
                    desc.setRotation({ x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
                }
                const body = this.physics.world.createRigidBody(desc);
                this.physics.world.createCollider(R.ColliderDesc.cuboid(c.half[0], c.half[1], c.half[2]), body);
                this.interiorBodies.push(body);
            }
        }

        // A few people inside, so the place is not deserted.
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7 });
        const spots: [number, number, number][] = built.floors > 1
            ? [[-20, 0, -20], [20, 0, -25], [-15, 0, 15], [25, 14, 10], [0, 14, -25], [-18, 28, 8]]
            : [[-20, 0, 8], [18, 0, 14], [-6, 0, -12], [26, 0, -6]];
        spots.forEach(([px, py, pz], i) => {
            if (py >= built.floors * 14) return;
            const geo = i % 2 === 0
                ? CitizenBuilder.createMaleCitizen(i % 4)
                : CitizenBuilder.createFemaleCitizen(i % 4);
            const npc = new THREE.Mesh(geo, mat);
            npc.scale.setScalar(2.0);
            npc.position.set(px, py, pz);
            npc.rotation.y = Math.random() * Math.PI * 2;
            this.interiorGroup.add(npc);
        });
    }

    /** Tear down the current interior's meshes and physics bodies. */
    private clearInterior() {
        while (this.interiorGroup.children.length) {
            this.interiorGroup.remove(this.interiorGroup.children[0]);
        }
        if (this.physics) {
            this.interiorBodies.forEach(b => this.physics!.world.removeRigidBody(b));
        }
        this.interiorBodies = [];
        this.currentInterior = null;
    }

    /**
     * The player's home block: a house with an attached garage, a driveway with
     * their car on it, and a small ring of neighbouring towers.
     *
     * This is the anchor the game is defined around — you start on the doorstep,
     * your car is in the drive, and the two yellow markers here (front door and
     * garage) are the first ones you ever walk into.
     */
    private setupHomeBase() {
        // Block centre between the roads at x=0/125 and z=0/125, set back from
        // the kerb so the driveway can meet the street cleanly.
        const origin = new THREE.Vector3(HOME_ORIGIN.x, 0, HOME_ORIGIN.z);
        this.house = HouseBuilder.build(origin);
        this.scene.add(this.house.group);
        this.houseColliders = this.house.colliders;

        this.markers.add(this.house.doorMarker, { kind: 'home' as InteriorKind }, 'HOME', 'enter');
        this.markers.add(this.house.garageMarker, null, 'GARAGE', 'garage');

        // The car sits on the driveway rather than floating on a slab of tarmac
        // 110 units from anything.
        const vehicleMat = new THREE.MeshStandardMaterial({ color: 0x1d5fbf, metalness: 0.85, roughness: 0.22 });
        this.playerCarMesh = new THREE.Mesh(VehicleBuilder.createRealisticCar(), vehicleMat);
        this.playerCarMesh.position.copy(this.house.carSpot);
        this.playerCarMesh.rotation.y = Math.PI;
        this.playerCarMesh.castShadow = true;
        this.scene.add(this.playerCarMesh);

        const sBike = new THREE.Mesh(VehicleBuilder.createBike(),
            new THREE.MeshStandardMaterial({ color: 0xc0392b, metalness: 0.7, roughness: 0.3 }));
        sBike.position.set(this.house.carSpot.x + 9, 0, this.house.carSpot.z - 6);
        sBike.rotation.y = Math.PI;
        sBike.castShadow = true;
        this.scene.add(sBike);

        // Player-rideable plane mesh (hidden until mounted)
        this.playerPlaneMesh = new THREE.Mesh(VehicleBuilder.createPlane(), new THREE.MeshStandardMaterial({ color: 0x00eeff, metalness: 1.0, roughness: 0.05, emissive: 0x004488, emissiveIntensity: 0.5 }));
        this.playerPlaneMesh.scale.set(2.5, 2.5, 2.5);
        this.playerPlaneMesh.visible = false;
        this.scene.add(this.playerPlaneMesh);

        // No filler towers around the home block. GameEngine snaps the
        // NeuralLandmarks to ±187.5 — the four diagonal blocks either side of
        // the house — so anything placed there stood inside a landmark. The
        // landmarks are the real neighbours, and they have doors.
    }

    private setupEnvironment() {
        // ── Island city plate ────────────────────────────────────────────
        // The city sits on a flat plate; everything beyond it (beach, sea bed,
        // mountains) comes from the shared height field in WorldConfig, so the
        // 3D world, the physics colliders and the map can never disagree.
        const groundTex = TextureBuilder.generateUrbanGroundTexture();
        groundTex.repeat.set(30, 30);
        // A pure white base colour under the texture made every open block read
        // as bleached concrete in full sun. Mid grey, and rougher so it stops
        // acting like a mirror for the sky.
        this.groundMaterial = new THREE.MeshStandardMaterial({ color: 0x8e8d86, map: groundTex, roughness: 0.82, metalness: 0.04 });
        const plate = (WORLD.BEACH_START + 40) * 2;
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(plate, plate), this.groundMaterial);
        ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
        this.scene.add(ground);

        this.buildTerrain();
        this.buildCoastline();
        this.buildCityInfill();
        this.buildShopfronts();

        // Landmark lobbies. GameEngine snaps landmarks to block centres when it
        // spawns them, so the marker has to use the same snap or it ends up
        // standing in the road next to the tower it belongs to.
        const BS = 125;
        NeuralLandmarks.forEach(l => {
            const x = Math.floor(l.pos.x / BS) * BS + 62.5;
            const z = Math.floor(l.pos.z / BS) * BS + 62.5;
            this.markers.add(new THREE.Vector3(x, 0, z + 34), { kind: 'office' as InteriorKind },
                l.name, 'enter', 6.5);
        });

        // ── Realistic trees along street grid (brown trunk + green canopy) ──
        const treeGeo = BuildingBuilder.createRealisticTree();
        const treeMat = new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, metalness: 0.0, roughness: 0.85
        });
        const TREE_RANGE = 2000, TREE_GRID = 125, TREE_OFFSET = 18;
        const treePositions: THREE.Vector3[] = [];
        for (let x = -TREE_RANGE; x <= TREE_RANGE; x += TREE_GRID) {
            for (let z = -TREE_RANGE; z <= TREE_RANGE; z += TREE_GRID) {
                if (Math.random() < 0.5) treePositions.push(new THREE.Vector3(x + TREE_OFFSET, 0, z + TREE_OFFSET));
                if (Math.random() < 0.5) treePositions.push(new THREE.Vector3(x - TREE_OFFSET, 0, z - TREE_OFFSET));
            }
        }
        this.treeMesh = new THREE.InstancedMesh(treeGeo, treeMat, treePositions.length);
        const tmpObj = new THREE.Object3D();
        treePositions.forEach((pos, i) => {
            tmpObj.position.copy(pos);
            tmpObj.scale.setScalar(0.8 + Math.random() * 0.7);
            tmpObj.rotation.y = Math.random() * Math.PI * 2;
            tmpObj.updateMatrix();
            this.treeMesh.setMatrixAt(i, tmpObj.matrix);
        });
        this.treeMesh.instanceMatrix.needsUpdate = true;
        this.treeMesh.castShadow = true;
        this.scene.add(this.treeMesh);

        // ── Green park lawns scattered through the inner city ──────────
        const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1.0, metalness: 0.0 });
        const parkSpots: [number, number, number][] = [
            [375, 375, 110], [-375, 375, 110], [375, -375, 110], [-375, -375, 110],
            [0, 625, 160], [625, 0, 160], [-625, 0, 130], [0, -625, 130],
        ];
        const grassGeo = BuildingBuilder.createGrassPatch(1);
        const parkMesh = new THREE.InstancedMesh(grassGeo, grassMat, parkSpots.length);
        parkSpots.forEach(([x, z, s], i) => {
            tmpObj.position.set(x, 0.15, z);
            tmpObj.scale.set(s, 1, s);
            tmpObj.rotation.set(0, 0, 0);
            tmpObj.updateMatrix();
            parkMesh.setMatrixAt(i, tmpObj.matrix);
        });
        parkMesh.instanceMatrix.needsUpdate = true;
        parkMesh.receiveShadow = true;
        this.scene.add(parkMesh);

        // Aerial perspective. WeatherSystem owns the fog from here on and
        // grades it between a night colour and a daylight one, so distance
        // reads as haze at noon instead of as a black void.
        this.scene.background = new THREE.Color(0x9fb4c8);
        this.scene.fog = new THREE.FogExp2(0x9fb4c8, 0.00011);

        // --- THE BAY ---
        // A live wave surface replaces the old pair of flat river planes.
        this.water = new WaterSystem(this.scene);

        // Rain, clouds, wind and lightning are all owned by WeatherSystem,
        // built in the constructor once this material exists.

        this.buildDistantSkyline();
    }

    /**
     * The mainland city across the bay.
     *
     * The previous backdrop ringed the world at 13,500–29,500 units, which put
     * it standing in open ocean and — measured against the fog falloff — left it
     * between 16% and 0.002% visible, i.e. invisible in clear air and entirely
     * gone in rain. 5,000 instances were being drawn for nothing.
     *
     * This version puts the towers on the far shore where the mountain ring
     * actually breaks the surface (~4,400 units out, ~76% visible), clusters
     * them into districts with a height falloff so they form a real skyline
     * rather than uniform noise, and seats every tower on the terrain.
     */
    private buildDistantSkyline() {
        const STYLES = 4;
        const DISTRICTS = 7;
        // Not scaled by DENSITY: the far skyline is a handful of instanced draw
        // calls covering very few pixels, and it is most of what makes the bay
        // read as a real city. Thinning it costs the view and buys no frames.
        const PER_DISTRICT = 190;

        // Muted glass-and-concrete, not neon — distance desaturates everything,
        // and a far skyline that glows harder than the city it backs looks fake.
        const tints = [0x6f7d95, 0x7d7488, 0x62798c, 0x86808f];
        const meshes: THREE.InstancedMesh[] = [];
        for (let s = 0; s < STYLES; s++) {
            const mat = new THREE.MeshStandardMaterial({
                color: new THREE.Color(tints[s]).multiplyScalar(0.55),
                map: TextureBuilder.generatePixelBuildingTexture(tints[s]),
                emissive: new THREE.Color(0xffd9a0),
                emissiveIntensity: 0.05,      // lit by the day/night cycle below
                metalness: 0.35,
                roughness: 0.62,
            });
            this.skylineMats.push(mat);
            const mesh = new THREE.InstancedMesh(
                BuildingBuilder.createPixelBuilding(s), mat, DISTRICTS * PER_DISTRICT);
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.layers.enable(1);
            this.scene.add(mesh);
            meshes.push(mesh);
        }

        const counts = new Array(STYLES).fill(0);

        for (let d = 0; d < DISTRICTS; d++) {
            // Spread the districts around the far shore.
            const bearing = (d / DISTRICTS) * Math.PI * 2 + 0.35;
            const dirX = Math.cos(bearing), dirZ = Math.sin(bearing);

            // Walk outward to the waterline. The range has to be generous:
            // the mountains rise at very different rates by bearing, and a
            // short search leaves whole sides of the bay with no skyline.
            let shoreR = -1;
            for (let r = WORLD.MOUNT_START; r < WORLD.MOUNT_END; r += 60) {
                if (terrainHeight(dirX * r, dirZ * r) > 30) { shoreR = r; break; }
            }
            if (shoreR < 0) continue;

            // Then push inland past the shore, or half the district's footprint
            // lands in the sea and gets thrown away.
            const spread = 520 + Math.random() * 260;
            const centreR = shoreR + spread * 0.85;
            const cx = dirX * centreR, cz = dirZ * centreR;
            for (let i = 0; i < PER_DISTRICT; i++) {
                // Square-root sampling clusters towers toward the centre.
                const a = Math.random() * Math.PI * 2;
                const rr = Math.sqrt(Math.random()) * spread;
                const x = cx + Math.cos(a) * rr;
                const z = cz + Math.sin(a) * rr;

                const ground = terrainHeight(x, z);
                if (ground < 4) continue;              // never build in the sea

                // Downtown falloff: tallest at the district core, low at the rim.
                const t = 1 - rr / spread;
                const h = 60 + Math.pow(t, 1.6) * 520 * (0.55 + Math.random() * 0.9);
                const w = 26 + Math.random() * 30;

                const style = Math.floor(Math.random() * STYLES);
                const idx = counts[style];
                if (idx >= meshes[style].instanceMatrix.count) continue;

                this.dummy.position.set(x, ground - 4, z);   // sink slightly into the slope
                this.dummy.scale.set(w, h / 10, w);          // base geo is ~3 units tall
                this.dummy.rotation.y = Math.random() * Math.PI;
                this.dummy.updateMatrix();
                meshes[style].setMatrixAt(idx, this.dummy.matrix);
                counts[style] = idx + 1;
            }
        }

        meshes.forEach((m, s) => { m.count = counts[s]; m.instanceMatrix.needsUpdate = true; });
    }

    // ── Mountains, beach and sea bed ──────────────────────────────────
    /**
     * Two vertex-coloured rings sampled from the shared height field: a
     * high-detail coastal band, and a coarser band covering the bay floor and
     * the mainland mountain range.
     */
    private buildTerrain() {
        const terrainMat = new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.94, metalness: 0.02,
            flatShading: false,
        });

        [COAST_RING, OFFSHORE_RING].forEach(spec => {
            const mesh = new THREE.Mesh(TerrainBuilder.createTerrainRing(spec), terrainMat);
            mesh.receiveShadow = true;
            mesh.castShadow = false;      // huge caster, negligible visual gain
            mesh.frustumCulled = false;
            mesh.layers.enable(1);        // show up on the radar layer
            this.scene.add(mesh);
            this.terrainMeshes.push(mesh);
        });
    }

    /**
     * Vice City dressing along the waterfront: palms, loungers, umbrellas,
     * boulders, two piers and a strip of pastel art-deco hotels.
     */
    private buildCoastline() {
        const obj = new THREE.Object3D();
        const propMat = new THREE.MeshStandardMaterial({
            color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0.05,
        });

        const place = (geo: THREE.BufferGeometry, spots: { x: number; z: number; y?: number; s?: number; r?: number }[]) => {
            if (!spots.length) return;
            const mesh = new THREE.InstancedMesh(geo, propMat, spots.length);
            spots.forEach((p, i) => {
                // Sit each prop on the sand rather than at y = 0, or the beach
                // furniture floats as the shore slopes away.
                obj.position.set(p.x, p.y ?? terrainHeight(p.x, p.z), p.z);
                obj.rotation.set(0, p.r ?? Math.random() * Math.PI * 2, 0);
                obj.scale.setScalar(p.s ?? 1);
                obj.updateMatrix();
                mesh.setMatrixAt(i, obj.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
        };

        // Walk the promenade and lay out props at each step along all four sides.
        const palms: { x: number; z: number; s: number }[] = [];
        const loungers: { x: number; z: number; r: number }[] = [];
        const umbrellas: { x: number; z: number }[] = [];
        const rocks: { x: number; z: number; y: number; s: number }[] = [];
        const hotels: { x: number; z: number; r: number }[] = [];

        const STEPS = 120;
        for (let side = 0; side < 4; side++) {
            const along = (t: number): [number, number, number] => {
                // Returns x, z and the outward-facing rotation for this side.
                const p = -WORLD.BEACH_START + 2 * WORLD.BEACH_START * t;
                switch (side) {
                    case 0: return [p, -WORLD.BEACH_START, Math.PI];
                    case 1: return [WORLD.BEACH_START, p, Math.PI / 2];
                    case 2: return [p, WORLD.BEACH_START, 0];
                    default: return [-WORLD.BEACH_START, p, -Math.PI / 2];
                }
            };
            const outward = (side === 0 || side === 3) ? -1 : 1;
            const axisIsX = side === 1 || side === 3;

            for (let i = 0; i < STEPS; i++) {
                const [bx, bz, rot] = along(i / STEPS);
                const push = (d: number): [number, number] =>
                    axisIsX ? [bx + outward * d, bz] : [bx, bz + outward * d];

                // Palms line the promenade edge
                if (Math.random() < 0.75) {
                    const [px, pz] = push(30 + Math.random() * 22);
                    palms.push({ x: px, z: pz, s: 0.85 + Math.random() * 0.5 });
                }
                // Loungers and umbrellas out on the dry sand
                if (Math.random() < 0.35) {
                    const [lx, lz] = push(90 + Math.random() * 60);
                    loungers.push({ x: lx, z: lz, r: rot + (Math.random() - 0.5) * 0.5 });
                }
                if (Math.random() < 0.18) {
                    const [ux, uz] = push(105 + Math.random() * 50);
                    umbrellas.push({ x: ux, z: uz });
                }
                // Boulders scattered through the surf line
                if (Math.random() < 0.22) {
                    const [rx, rz] = push(250 + Math.random() * 120);
                    rocks.push({ x: rx, z: rz, y: WORLD.SEA_LEVEL - 1, s: 0.7 + Math.random() * 1.6 });
                }
                // Art-deco hotels face the sea from just inside the city edge
                if (i % 7 === 3) {
                    const [hx, hz] = push(-40);
                    hotels.push({ x: hx, z: hz, r: rot });
                }
            }
        }

        place(TerrainBuilder.createPalmTree(), palms);
        place(TerrainBuilder.createLounger(), loungers);
        place(TerrainBuilder.createUmbrella(), umbrellas);
        place(TerrainBuilder.createRock(3), rocks);

        // Hotels get their own instanced mesh per silhouette variant
        for (let v = 0; v < 5; v++) {
            const slice = hotels.filter((_, i) => i % 5 === v);
            place(TerrainBuilder.createDecoHotel(v), slice);
        }

        // Two piers reaching out over the water, on opposite shores
        const pierGeo = TerrainBuilder.createPier(420, 4);
        [{ x: 0, z: -WORLD.BEACH_START - 40, r: 0 },
         { x: WORLD.BEACH_START + 40, z: 0, r: -Math.PI / 2 }].forEach(p => {
            const pier = new THREE.Mesh(pierGeo, propMat);
            pier.position.set(p.x, 0, p.z);
            pier.rotation.y = p.r;
            pier.castShadow = true;
            this.scene.add(pier);
        });
    }

    /**
     * Low-rise fabric between the towers.
     *
     * The economy buildings sit one per 125-unit block, which left the city
     * looking mostly empty. These fill the block corners with real modelled
     * mid-rises — never scaled, so their detail survives at street level.
     *
     * Corner lots are chosen to clear both the roadway (±19.5 from each grid
     * line) and the central tower footprint (37.5-87.5 within the block).
     */
    private buildCityInfill() {
        const BS = 125;
        const RANGE = WORLD.CITY_HALF - BS;
        // Eight lots per block — the four corners plus a mid-lot on each edge.
        // Four corners left the middle of every street frontage empty, which is
        // what made the city read as a grid of pavilions instead of a city.
        // 28 units in from the boundary clears the 19.5-unit road+pavement edge.
        const LOTS: [number, number][] = [
            [28, 28], [28, 97], [97, 28], [97, 97],
            [62, 28], [62, 97], [28, 62], [97, 62],
        ];
        const VARIANTS = 6;
        /** Chance a lot is built on. Phones carry a thinner city. */
        const FILL = IS_MOBILE ? 0.42 : 0.68;
        /**
         * Which interior a mid-rise opens into, by variant. Low-rise blocks are
         * apartments; the taller ones are offices — so walking into two
         * neighbouring buildings does not give you the same room twice.
         */
        const INFILL_KINDS: InteriorKind[] = ['apartment', 'apartment', 'office', 'office', 'office', 'apartment'];
        /** Half-width of createMidRise, and where its canopy/door face sits. */
        const MIDRISE_HALF = 6;

        // One instanced mesh per (floor count, style) so heights vary without
        // scaling — scaling is what wrecked the detail on the main towers.
        const meshes: THREE.InstancedMesh[] = [];
        const counts: number[] = [];
        const CAP = 1400;
        for (let v = 0; v < VARIANTS; v++) {
            const floors = 3 + v;
            const tint = [0x8a8f99, 0x9a8f80, 0x7f8a92, 0x94897f, 0x86909a, 0x8f8a84][v];
            const mat = new THREE.MeshStandardMaterial({
                color: new THREE.Color(tint).multiplyScalar(0.75),
                map: TextureBuilder.generatePixelBuildingTexture(tint),
                emissive: new THREE.Color(0xffd9a0),
                emissiveIntensity: 0.06,
                roughness: 0.72,
                metalness: 0.18,
            });
            this.skylineMats.push(mat);          // lit by the day/night cycle
            const mesh = new THREE.InstancedMesh(BuildingBuilder.createMidRise(floors, v), mat, CAP);
            mesh.count = 0;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.layers.enable(1);
            this.scene.add(mesh);
            meshes.push(mesh);
            counts.push(0);
        }

        for (let bx = -RANGE; bx <= RANGE; bx += BS) {
            for (let bz = -RANGE; bz <= RANGE; bz += BS) {
                if (Math.abs(bx) < 200 && Math.abs(bz) < 200) continue;   // keep the centre clear
                for (const [ox, oz] of LOTS) {
                    if (Math.random() > FILL) continue;
                    const v = Math.floor(Math.random() * VARIANTS);
                    const idx = counts[v];
                    if (idx >= CAP) continue;
                    const x = bx + ox, z = bz + oz;
                    // Face the door at the nearest street rather than at random,
                    // so the entry marker always lands on a pavement.
                    const rotY = this.doorFacing(ox, oz, BS);
                    this.dummy.position.set(x, 0, z);
                    this.dummy.rotation.set(0, rotY, 0);
                    this.dummy.scale.setScalar(1);        // never scaled — see above
                    this.dummy.updateMatrix();
                    meshes[v].setMatrixAt(idx, this.dummy.matrix);
                    counts[v] = idx + 1;

                    // Every one of these is a real door. The marker sits just
                    // off the canopy on the building's local +Z face, and draws
                    // only from close range so a block is not a wall of columns.
                    const door = new THREE.Vector3(0, 0, MIDRISE_HALF + 3.4)
                        .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
                    this.markers.add(
                        new THREE.Vector3(x + door.x, 0, z + door.z),
                        { kind: INFILL_KINDS[v] },
                        INFILL_KINDS[v] === 'apartment' ? 'APARTMENTS' : 'OFFICES',
                        'enter', 4.5, 70,
                    );
                }
            }
        }

        let total = 0;
        meshes.forEach((m, v) => { m.count = counts[v]; m.instanceMatrix.needsUpdate = true; total += counts[v]; });
        this.log(`${total} CITY BLOCKS BUILT OUT.`);
    }

    /**
     * Rotation that turns a lot's door toward the nearest block edge, i.e. the
     * street. Local +Z is the face carrying the canopy in `createMidRise`.
     */
    private doorFacing(ox: number, oz: number, blockSize: number): number {
        const toEdge = [oz, blockSize - oz, ox, blockSize - ox];   // -Z, +Z, -X, +X
        let side = 0;
        for (let i = 1; i < 4; i++) if (toEdge[i] < toEdge[side]) side = i;
        return [Math.PI, 0, -Math.PI / 2, Math.PI / 2][side];
    }

    /**
     * Give a newly built structure a door.
     *
     * Player-placed buildings had no marker at all, so the only enterable
     * things in the world were the house, the shops and the landmarks — you
     * could build a data centre and never get inside it. GameEngine calls this
     * as soon as a building is placed.
     */
    public registerBuildingEntrance(
        type: BuildingType, x: number, z: number, label: string, drawRange = 200,
    ) {
        // Buildings are placed on the block centre; the marker goes on the
        // south frontage, clear of the footprint.
        const halfFootprint = (Renderer.BLDG_XZ[type] ?? 5) * 4;
        const offset = Math.min(48, halfFootprint + 8);
        this.markers.add(
            new THREE.Vector3(x, 0, z + offset),
            { kind: this.interiorKindFor(type) },
            label.toUpperCase(), 'enter', 6, drawRange,
        );
    }

    /** Which interior a given building type opens into. */
    private interiorKindFor(type: BuildingType): InteriorKind {
        switch (type) {
            case BuildingType.GunStore: return 'gunstore';
            case BuildingType.VLMVilla: return 'apartment';
            default: return 'office';
        }
    }

    /**
     * Street-level businesses: pizza place, diner, market, club, gun store.
     *
     * Each is a small exterior storefront with a lit sign, registered in
     * `shops` so H can open its interior. These are what make the streets feel
     * inhabited rather than a grid of anonymous towers.
     */
    private buildShopfronts() {
        const KINDS: { kind: InteriorKind; sign: string; body: number; neon: number }[] = [
            { kind: 'pizza',    sign: "TONY'S PIZZA",   body: 0xa8321f, neon: 0xffd24a },
            { kind: 'diner',    sign: 'NEON DINER',     body: 0x1f6f8a, neon: 0xff4f8b },
            { kind: 'market',   sign: '24/7 MARKET',    body: 0x2f7d4f, neon: 0xfff05a },
            { kind: 'club',     sign: 'CLUB SATURATION',body: 0x2a1440, neon: 0xff2bd0 },
            { kind: 'gunstore', sign: 'AMMU-NATION',    body: 0x4a423a, neon: 0xff3b2b },
        ];

        const BS = 125;
        const RANGE = WORLD.CITY_HALF - BS;
        let n = 0;

        for (let x = -RANGE; x <= RANGE; x += BS * 2) {
            for (let z = -RANGE; z <= RANGE; z += BS * 2) {
                // Keep the very centre and the spawn promenade clear.
                if (Math.abs(x) < 200 && Math.abs(z) < 200) continue;
                if (Math.random() > 0.42) continue;

                const spec = KINDS[n % KINDS.length];
                n++;

                // Sit the storefront just inside the block, off the roadway.
                const px = x + 46, pz = z + 46;
                const rotY = Math.floor(Math.random() * 4) * (Math.PI / 2);

                const shop = new THREE.Group();
                const bodyMat = new THREE.MeshStandardMaterial({ color: spec.body, roughness: 0.72, metalness: 0.1 });
                const neonMat = new THREE.MeshStandardMaterial({
                    color: spec.neon, emissive: spec.neon, emissiveIntensity: 1.9, roughness: 0.35,
                });
                const glassMat = new THREE.MeshStandardMaterial({
                    color: 0x8fd0ff, emissive: 0x8fd0ff, emissiveIntensity: 0.5,
                    transparent: true, opacity: 0.42, roughness: 0.12, metalness: 0.5,
                });

                // Box body with a parapet and a deep shopfront window
                const shell = new THREE.Mesh(new THREE.BoxGeometry(30, 15, 24), bodyMat);
                shell.position.y = 7.5;
                shell.castShadow = true; shell.receiveShadow = true;
                shop.add(shell);
                const parapet = new THREE.Mesh(new THREE.BoxGeometry(32, 1.4, 26), bodyMat);
                parapet.position.y = 15.6; shop.add(parapet);
                const glassPane = new THREE.Mesh(new THREE.BoxGeometry(22, 7, 0.4), glassMat);
                glassPane.position.set(0, 5.5, 12.2); shop.add(glassPane);
                // Awning over the entrance
                const awning = new THREE.Mesh(new THREE.BoxGeometry(26, 0.6, 4), neonMat);
                awning.position.set(0, 10.2, 13.6); shop.add(awning);
                // Sign band + blade sign, both lit
                const band = new THREE.Mesh(new THREE.BoxGeometry(24, 3, 0.5), neonMat);
                band.position.set(0, 13, 12.4); shop.add(band);
                const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 8, 5), neonMat);
                blade.position.set(15.4, 11, 6); shop.add(blade);
                // Door recess
                const door = new THREE.Mesh(new THREE.BoxGeometry(6, 8, 0.4), new THREE.MeshStandardMaterial({ color: 0x1a1a20 }));
                door.position.set(-9, 4, 12.3); shop.add(door);

                shop.position.set(px, 0, pz);
                shop.rotation.y = rotY;
                this.scene.add(shop);

                this.shops.push({ pos: new THREE.Vector3(px, 0, pz), kind: spec.kind, name: spec.sign });

                // The marker goes on the pavement in front of the door, not at
                // the centre of the building — the door is on the +Z face
                // before the shop is rotated into place.
                const doorLocal = new THREE.Vector3(-9, 0, 16.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
                this.markers.add(new THREE.Vector3(px + doorLocal.x, 0, pz + doorLocal.z),
                    { kind: spec.kind }, spec.sign, 'enter');
            }
        }
        this.log(`${this.shops.length} STREET BUSINESSES OPEN. STAND IN A YELLOW MARKER AND PRESS H.`);
    }

    // ── Roads, sidewalks, crossings + street furniture ────────────────
    private setupRoads() {
        const network = RoadBuilder.createRoadNetwork(1750);
        this.scene.add(network);

        const GRID = 125, RANGE = 1250;
        const obj = new THREE.Object3D();
        const benchPos: [number, number, number][] = [];
        const hydPos: [number, number, number][] = [];
        const lightPos: [number, number, number, number][] = []; // x,z,rotY
        const busPos: [number, number, number][] = [];

        for (let x = -RANGE; x <= RANGE; x += GRID) {
            for (let z = -RANGE; z <= RANGE; z += GRID) {
                const edge = 15 + 4.5; // road half + half sidewalk
                const r = Math.random();
                if (r < 0.18) benchPos.push([x + edge, 1, z + 30]);
                else if (r < 0.30) hydPos.push([x + edge, 0, z - 30]);
                else if (r < 0.36) busPos.push([x - edge, 0, z]);
                // Traffic light at most intersections
                if (Math.random() < 0.4) lightPos.push([x + 19, z + 19, Math.random() * Math.PI * 2, 0]);
            }
        }

        const place = (geo: THREE.BufferGeometry, mat: THREE.Material, list: number[][], castShadow = true) => {
            const mesh = new THREE.InstancedMesh(geo, mat, list.length || 1);
            mesh.castShadow = castShadow;
            list.forEach((p, i) => {
                obj.position.set(p[0], p[1] || 0, p[2]);
                obj.rotation.set(0, p[3] ?? Math.random() * Math.PI, 0);
                obj.scale.setScalar(1);
                obj.updateMatrix();
                mesh.setMatrixAt(i, obj.matrix);
            });
            mesh.count = list.length;
            mesh.instanceMatrix.needsUpdate = true;
            this.scene.add(mesh);
        };

        const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.8, metalness: 0.1 });
        const redMat = new THREE.MeshStandardMaterial({ color: 0xcc2b2b, roughness: 0.5, metalness: 0.3, emissive: 0x330000, emissiveIntensity: 0.3 });
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.5, metalness: 0.7 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x335577, roughness: 0.2, metalness: 0.6, transparent: true, opacity: 0.7 });

        if (benchPos.length) place(RoadBuilder.createBench(), woodMat, benchPos.map(p => [p[0], p[1], p[2], Math.random() * Math.PI]));
        if (hydPos.length) place(RoadBuilder.createHydrant(), redMat, hydPos);
        if (busPos.length) place(RoadBuilder.createBusStop(), glassMat, busPos.map(p => [p[0], p[1], p[2], Math.PI / 2]));

        // Traffic light poles + cycling signal lamps
        if (lightPos.length) {
            place(RoadBuilder.createTrafficLightPole(), poleMat, lightPos.map(p => [p[0], 0, p[1], p[2]]));
            this.signalMat = new THREE.MeshStandardMaterial({ color: 0x113311, emissive: 0x22ff44, emissiveIntensity: 2.0 });
            this.signalMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 8, 6), this.signalMat, lightPos.length);
            lightPos.forEach((p, i) => {
                obj.position.set(p[0], 8.0, p[1]);
                obj.rotation.set(0, 0, 0); obj.scale.setScalar(1); obj.updateMatrix();
                this.signalMesh.setMatrixAt(i, obj.matrix);
            });
            this.signalMesh.instanceMatrix.needsUpdate = true;
            this.scene.add(this.signalMesh);
        }
    }

    // Cycle signals green↔red; returns true while red (vehicles should yield).
    private updateTraffic(dt: number): boolean {
        if (!this.signalMat) return false;
        this.trafficTimer += dt;
        if (this.trafficTimer > 6) {
            this.trafficTimer = 0;
            this.trafficGreen = !this.trafficGreen;
            if (this.trafficGreen) { this.signalMat.color.setHex(0x113311); this.signalMat.emissive.setHex(0x22ff44); }
            else { this.signalMat.color.setHex(0x331111); this.signalMat.emissive.setHex(0xff3322); }
        }
        return !this.trafficGreen;
    }

    /**
     * Spawn traffic onto the road grid.
     *
     * Cars used to be given a random position on a circle and a random tangent
     * velocity, so they drove diagonally across blocks, through buildings and
     * over the parks. Every car now belongs to a numbered street, sits in the
     * right-hand lane of it, and drives along it.
     */
    private setupTraffic() {
        const carMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.75 });
        const policeMat = new THREE.MeshStandardMaterial({ color: 0x3355ff, roughness: 0.28, metalness: 0.7, emissive: 0x0011ff, emissiveIntensity: 0.25 });
        const bikeMat = new THREE.MeshStandardMaterial({ color: 0xff00ff, roughness: 0.3, metalness: 0.7 });
        this.vehicleMesh = new THREE.InstancedMesh(VehicleBuilder.createRealisticCar(), carMat, TRAFFIC_CARS);
        this.policeMesh = new THREE.InstancedMesh(VehicleBuilder.createPoliceCar(), policeMat, TRAFFIC_POLICE);
        this.bikeMesh = new THREE.InstancedMesh(VehicleBuilder.createBike(), bikeMat, 100);
        this.vehicleMesh.castShadow = this.policeMesh.castShadow = true;

        const carColors = [0xb03a2e, 0x1f618d, 0x196f3d, 0xb7950b, 0x6c3483, 0x117a8b, 0xd5d8dc, 0x4d5656];

        for (let i = 0; i < TRAFFIC_CARS + TRAFFIC_POLICE; i++) {
            const isPolice = i >= TRAFFIC_CARS;
            const car = this.spawnRoadVehicle(isPolice);
            car.color = isPolice ? 0x3355ff : carColors[Math.floor(Math.random() * carColors.length)];
            this.vehicleData.push(car);
        }

        this.vehicleMesh.count = TRAFFIC_CARS;
        this.policeMesh.count = TRAFFIC_POLICE;
        this.bikeMesh.count = 0;

        this.scene.add(this.vehicleMesh, this.policeMesh, this.bikeMesh);
    }

    /** One car, placed in lane on a randomly chosen street. */
    private spawnRoadVehicle(isPolice: boolean) {
        const axis: 'x' | 'z' = Math.random() < 0.5 ? 'x' : 'z';
        const dir = Math.random() < 0.5 ? 1 : -1;
        const lineIdx = Math.floor(Math.random() * (ROAD_LINES * 2 + 1)) - ROAD_LINES;
        const line = lineIdx * RoadBuilder.GRID;
        const along = (Math.random() * 2 - 1) * ROAD_RANGE;
        const speed = (isPolice ? 34 : 20 + Math.random() * 22);

        const v = {
            axis, dir, line, speed,
            pos: new THREE.Vector3(0, 0.5, 0),
            vel: new THREE.Vector3(),
            isPolice, health: isPolice ? 150 : 100, isDead: false,
            color: 0xffffff,
        };
        if (axis === 'x') { v.pos.x = along; v.pos.z = line + LANE_OFFSET * dir; }
        else { v.pos.z = along; v.pos.x = line - LANE_OFFSET * dir; }
        this.applyRoadVelocity(v);
        return v;
    }

    /** Point the car down its street at its cruising speed. */
    private applyRoadVelocity(v: any) {
        if (v.axis === 'x') v.vel.set(v.speed * v.dir, 0, 0);
        else v.vel.set(0, 0, v.speed * v.dir);
    }

    /**
     * Drive one car a frame along its street, turning at junctions.
     *
     * `brake` is the red-light factor from updateTraffic(). Cars keep to the
     * right-hand lane; a turn re-seats them in the correct lane of the new
     * street so they never end up driving into oncoming traffic.
     */
    private driveVehicle(v: any, dt: number, brake: number) {
        const G = RoadBuilder.GRID;
        const before = v.axis === 'x' ? v.pos.x : v.pos.z;
        const travelled = v.speed * v.dir * dt * brake;
        const after = before + travelled;

        // Did we cross a junction centre this frame?
        const crossed = Math.floor(before / G) !== Math.floor(after / G);
        if (crossed && brake > 0.5 && Math.random() < 0.22) {
            const junction = Math.round(after / G) * G;
            const oldLine = v.line;
            v.axis = v.axis === 'x' ? 'z' : 'x';
            v.line = junction;
            v.dir = Math.random() < 0.5 ? 1 : -1;
            // Free coordinate carries over from the street we just left.
            if (v.axis === 'x') { v.pos.x = oldLine; v.pos.z = v.line + LANE_OFFSET * v.dir; }
            else { v.pos.z = oldLine; v.pos.x = v.line - LANE_OFFSET * v.dir; }
            this.applyRoadVelocity(v);
            return;
        }

        if (v.axis === 'x') { v.pos.x = after; v.pos.z = v.line + LANE_OFFSET * v.dir; }
        else { v.pos.z = after; v.pos.x = v.line - LANE_OFFSET * v.dir; }

        // Reaching the end of the grid, turn onto the perimeter street rather
        // than wrapping across the map or driving off into the bay.
        if (Math.abs(after) > ROAD_RANGE) {
            v.dir = -v.dir;
            if (v.axis === 'x') { v.pos.x = Math.sign(after) * ROAD_RANGE; v.pos.z = v.line + LANE_OFFSET * v.dir; }
            else { v.pos.z = Math.sign(after) * ROAD_RANGE; v.pos.x = v.line - LANE_OFFSET * v.dir; }
        }
        this.applyRoadVelocity(v);
    }

    private setupFlights() {
        this.planeMesh = new THREE.InstancedMesh(VehicleBuilder.createPlane(), new THREE.MeshStandardMaterial({ color: 0xffffff }), 20);
        for(let i=0; i<20; i++) this.planeData.push({ pos: new THREE.Vector3((Math.random()-0.5)*4000, 400, (Math.random()-0.5)*4000) });
        this.scene.add(this.planeMesh);
    }

    private setupCitizens() {
        const VARIANTS = 4;           // outfit variants per gender
        const CAP = 120;              // instance capacity per variant mesh
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, metalness: 0.0 });

        // Build one instanced mesh per (gender, variant) for crowd variety.
        for (let v = 0; v < VARIANTS; v++) {
            const mGeo = CitizenBuilder.createMaleCitizen(v);
            const fGeo = CitizenBuilder.createFemaleCitizen(v);
            const mMesh = new THREE.InstancedMesh(mGeo, skinMat, CAP);
            const fMesh = new THREE.InstancedMesh(fGeo, skinMat, CAP);
            mMesh.castShadow = fMesh.castShadow = true;
            this.citizenMeshes.push({ mesh: mMesh, gender: 'male', variant: v });
            this.citizenMeshes.push({ mesh: fMesh, gender: 'female', variant: v });
        }
        // Keep legacy refs pointing at first variants
        this.maleCitizenMesh = this.citizenMeshes[0].mesh;
        this.femaleCitizenMesh = this.citizenMeshes[1].mesh;

        const counts = new Array(this.citizenMeshes.length).fill(0);
        for (let i = 0; i < CITIZENS; i++) {
            const gender = Math.random() > 0.5 ? 'male' : 'female';
            const variant = Math.floor(Math.random() * VARIANTS);
            // mesh index: gender interleaved (male=even, female=odd)
            const mi = variant * 2 + (gender === 'male' ? 0 : 1);
            if (counts[mi] >= CAP) continue;
            counts[mi]++;
            // Pedestrians belong to a pavement, the same way traffic belongs to
            // a street. Wandering them freely across the map walked crowds
            // through buildings, across parks and into oncoming traffic.
            const axis: 'x' | 'z' = Math.random() < 0.5 ? 'x' : 'z';
            const dir = Math.random() < 0.5 ? 1 : -1;
            const side = Math.random() < 0.5 ? 1 : -1;
            const line = (Math.floor(Math.random() * (ROAD_LINES * 2 + 1)) - ROAD_LINES) * RoadBuilder.GRID;
            const along = (Math.random() * 2 - 1) * ROAD_RANGE;
            const off = SIDEWALK_OFFSET * side + (Math.random() - 0.5) * 3;
            const pos = axis === 'x'
                ? new THREE.Vector3(along, 0.5, line + off)
                : new THREE.Vector3(line + off, 0.5, along);
            this.citizenData.push({
                gender, variant, mi,
                axis, dir, line, off,
                pos,
                rot: axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI),
                speed: 1.5 + Math.random() * 2.5,
                health: 100, isDead: false, deathTimer: 0,
                nextBark: 4 + Math.random() * 16,
            });
        }
        this.citizenMeshes.forEach((cm, i) => { cm.mesh.count = counts[i]; this.scene.add(cm.mesh); });
    }

    private initInstancedMeshes() {
        for (const [key, config] of Object.entries(BuildingConfigs)) {
            const type = Number(key) as BuildingType;
            if (type === BuildingType.Empty) continue;
            let geo: THREE.BufferGeometry;
            switch (type) {
                case BuildingType.DataCenter:     geo = BuildingBuilder.createDataCenter(); break;
                case BuildingType.GPUCluster:     geo = BuildingBuilder.createGPUCluster(); break;
                case BuildingType.ResearchLab:    geo = BuildingBuilder.createResearchLab(); break;
                case BuildingType.SmallModel:     geo = BuildingBuilder.createSmallModel(); break;
                case BuildingType.MediumModel:    geo = BuildingBuilder.createPixelBuilding(2); break;
                case BuildingType.LLMTower:       geo = BuildingBuilder.createLLMTower(); break;
                case BuildingType.VLMVilla:       geo = BuildingBuilder.createVLMVilla(); break;
                case BuildingType.InferenceFactory: geo = BuildingBuilder.createInferenceFactory(); break;
                case BuildingType.AgentHub:       geo = BuildingBuilder.createAgentHub(); break;
                case BuildingType.SingularityNexus: geo = BuildingBuilder.createSingularityNexus(); break;
                case BuildingType.GunStore:       geo = BuildingBuilder.createPixelBuilding(3); break;
                case BuildingType.Landmark:       geo = BuildingBuilder.createLandmark(); break;
                case BuildingType.PowerPlant:     geo = BuildingBuilder.createPowerPlant(); break;
                case BuildingType.SolarFarm:      geo = BuildingBuilder.createSolarFarm(); break;
                case BuildingType.FusionPlant:    geo = BuildingBuilder.createFusionPlant(); break;
                case BuildingType.Housing:        geo = BuildingBuilder.createHousing(); break;
                case BuildingType.Arcology:       geo = BuildingBuilder.createArcology(); break;
                case BuildingType.TransitHub:     geo = BuildingBuilder.createTransitHub(); break;
                case BuildingType.AGICore:        geo = BuildingBuilder.createAGICore(); break;
                default:                          geo = BuildingBuilder.createPixelBuilding();
            }
            const mat = new THREE.MeshStandardMaterial({
                color: new THREE.Color(config.color).multiplyScalar(0.15), // Dark tinted base
                map: TextureBuilder.generatePixelBuildingTexture(config.color),
                emissive: config.color,
                emissiveIntensity: 0.25, // Subtle glow — boosted at night by update loop
                metalness: 0.6,
                roughness: 0.4
            });
            const mesh = new THREE.InstancedMesh(geo, mat, 5000);
            mesh.count = 0;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.layers.enable(1);
            this.scene.add(mesh);
            this.instancedMeshes.set(type, mesh);
        }
    }

    public deployCharacter(color: number, acc: number, suitIndex = 0) {
        if (this.characterMesh) this.scene.remove(this.characterMesh);
        this.suitIndex = suitIndex;
        const char = CharacterBuilder.createCharacter(color, acc, suitIndex);
        if (char) {
            this.characterMesh = char;
            this.scene.add(this.characterMesh);
            if (this.physics) {
                this.playerController = new PlayerController(this.characterMesh, this.camera, this.physics.world);
                this.cameraMode = CameraMode.ThirdPerson;
                this.isFPSMode = true;
                this.orbitControls.enabled = false;
                // Start on your own doorstep. The game is defined around the
                // house: your car is in the drive beside you and the two yellow
                // markers here are the first ones you ever step into.
                const step = this.house.doorstep;
                this.playerController.setPosition(new THREE.Vector3(step.x, 4, step.z));
                this.cameraYaw = 0;   // looking back at the front door
                // Pointer lock does not exist on touch, and the crosshair is
                // normally revealed by the pointerlockchange handler — so on
                // mobile it has to be turned on explicitly.
                if (this.mobile) this.aim?.setVisible(true);
                this.switchWeapon(0); // default Pistol, sync HUD
                const wHud = document.getElementById('weapon-hud');
                if (wHud) wHud.style.display = 'block';
                // Powers unlock with the body; the HUD bar only shows for heroes.
                this.powers.enabled = true;
                const pHud = document.getElementById('power-hud');
                if (pHud) pHud.style.display = 'block';
                this.log(this.suitIndex > 0
                    ? 'SUPERHUMAN PROTOCOL ONLINE — X FLY · Z DASH · Y BEAM · U SMASH · N POUND · I SHIELD'
                    : 'POWER HARNESS ONLINE — X FLY · Z DASH · Y BEAM · U SMASH · N POUND · I SHIELD');
            }
        }
    }

    /**
     * The touch pad is only useful when the player is actually in the world:
     * not on the menus, and not under a full-screen panel, where its buttons
     * would sit on top of the panel's own controls.
     */
    private static readonly BLOCKING_PANELS = [
        'main-menu', 'character-setup', 'garage-overlay',
        'phone-overlay', 'city-map-panel', 'controls-overlay',
    ];

    private touchPadShouldShow(): boolean {
        if (!(window as any).__GAME_STARTED__) return false;
        for (const id of Renderer.BLOCKING_PANELS) {
            const el = document.getElementById(id);
            if (el && getComputedStyle(el).display !== 'none') return false;
        }
        return true;
    }

    /**
     * Spawn attackers on the player (Phase 15).
     *
     * The event system calls this when the player chooses to defend a facility
     * personally, which is how combat earns its place in a city builder: it is
     * one of the answers to an economic crisis, not a separate game.
     */
    public spawnHostileWave(count: number) {
        const at = this.characterMesh?.position ?? new THREE.Vector3();
        this.heroes?.spawnHostiles(count, at);
        this.wantedLevel = Math.max(this.wantedLevel, 2);
        this.notify(`⚠ ${count} HOSTILES INBOUND`);
    }

    /** Dolly the third-person camera. Shared by the mouse wheel and pinch-zoom. */
    public zoomBy(delta: number) {
        if (this.cameraMode !== CameraMode.ThirdPerson) return;
        this.targetZoomDistance = THREE.MathUtils.clamp(this.targetZoomDistance + delta, 5, 40);
    }

    /**
     * Turn the camera by a screen-space delta in pixels. Pointer-lock mouse look
     * and the touch look surface both funnel through the same maths, so they
     * cannot drift apart.
     */
    public applyLook(dx: number, dy: number, scale = 0.003) {
        const s = scale * (this.aim?.sensitivity ?? 1);
        this.cameraYaw -= dx * s;
        this.cameraPitch = Math.max(-1.35, Math.min(1.35, this.cameraPitch + dy * s));
    }

    private setupInput() {
        window.addEventListener('keydown', (e) => {
            const ge = (window as any).__GAME_ENGINE__;
            if (e.code === 'KeyV') this.toggleCameraMode();
            else if (e.code === 'KeyE') {
                if (!this.characterMesh) return;
                // E is now ONLY for Purchase (Handled in GameEngine click, but check logic here if needed)
                const parcel = ge?.landManager.getParcelAt(this.characterMesh.position.x, this.characterMesh.position.z);
                if (parcel && !parcel.owner) {
                    // Purchase logic is in GameEngine click, but we can trigger it here for keyboard consistency
                    const landCost = parcel.price;
                    if (ge.landManager.purchaseParcel(parcel.id, 'Architect-01', landCost, globalResources.revenue)) {
                        globalResources.revenue -= landCost;
                        (window as any).__GAME_UI__?.showNotification(`PARCEL PURCHASED: $${landCost.toLocaleString()}`);
                        if (ge.marketGridVisible) ge.refreshMarketGrid();
                    } else { (window as any).__GAME_UI__?.showNotification(`INSUFFICIENT FUNDS`, true); }
                }
            }
            else if (e.code === 'KeyH') this.toggleInterior(ge?.world);
            else if (e.code === 'KeyQ') this.meleeAttack();
            else if (e.code === 'KeyM') this.openCityMap(ge?.world);
            else if (e.code === 'Digit1') this.switchWeapon(0);
            else if (e.code === 'Digit2') this.switchWeapon(1);
            else if (e.code === 'Digit3') this.switchWeapon(2);
            else if (e.code === 'Digit4') this.switchWeapon(3);
            else if (e.code === 'Digit5') this.switchWeapon(4);
            else if (e.code === 'Enter') this.fastTravelToWaypoint();
            else if (e.code === 'KeyB') this.toggleBoat();
            else if (e.code === 'KeyF') this.toggleVehicle();
            else if (e.code === 'KeyG') this.togglePlane();
            else if (e.code === 'KeyJ') this.toggleJetpack();
            else if (e.code === 'KeyR') this.toggleRadio();
            else if (e.code === 'KeyT') this.skipTrack();
            else if (e.code === 'KeyO') this.weather.cycle();
            else if (e.code === 'KeyL') this.timeOfDay = (this.timeOfDay + 4) % 24;
            else if (e.code === 'KeyK') {
                this.viceMode = !this.viceMode;
                if (this.viceMode) this.timeOfDay = 18.3; // lock to golden hour
                (window as any).__GAME_UI__?.logFeed(this.viceMode ? 'VICE SUNSET MODE: ON' : 'VICE SUNSET MODE: OFF');
                (window as any).__GAME_UI__?.showNotification(this.viceMode ? '🌅 VICE SUNSET' : 'NORMAL CYCLE');
            }
        });
    }

    public toggleCameraMode() {
        this.cameraMode = (this.cameraMode + 1) % 3;
        this.isFPSMode = this.cameraMode !== CameraMode.Mayor;
        if (this.isFPSMode) {
            this.orbitControls.enabled = false;
        } else {
            if (document.pointerLockElement) document.exitPointerLock();
            this.orbitControls.enabled = true;
            this.aim?.setVisible(false);
            const cur = document.getElementById('game-cursor');
            if (cur) cur.style.display = 'block';
            if (this.characterMesh) this.orbitControls.target.copy(this.characterMesh.position);
            this.orbitControls.update();
        }
    }

    public meleeAttack() {
        if (!this.characterMesh || !this.isFPSMode) return;
        const playerPos = this.characterMesh.position;
        const MELEE_RANGE = 6;
        let hit = false;

        // Hit nearby citizens
        for (const c of this.citizenData) {
            if (c.isDead) continue;
            if (c.pos.distanceTo(playerPos) < MELEE_RANGE) {
                c.health -= 40;
                const kb = new THREE.Vector3().subVectors(c.pos, playerPos).normalize().multiplyScalar(12);
                c.pos.add(kb);
                c.rot += Math.PI;
                if (c.health <= 0) { c.isDead = true; c.deathTimer = 3; }
                hit = true;
                this.onDamage(c.pos, 40, c.isDead);
                this.wantedLevel = Math.min(5, this.wantedLevel + 1);
                this.wantedDecayTimer = 0;
                break;
            }
        }
        // Punches land on capes too, at close range.
        if (!hit) {
            const caped = this.damageHeroes(playerPos, MELEE_RANGE + 2, 60);
            if (caped.hits > 0) { hit = true; this.onDamage(playerPos, 60, caped.kills > 0); }
        }
        // Camera shake on punch
        this.shakeIntensity = 0.15;
        (window as any).__GAME_UI__?.showNotification(hit ? '👊 STRIKE!' : '👊 MISSED');
        (window as any).__GAME_UI__?.logFeed(hit ? 'MELEE HIT' : 'MELEE MISS');
    }

    /**
     * Enter or leave a building.
     *
     * Entry is now decided by the yellow marker you are standing in, not by a
     * "nearest of four hundred towers within eighty metres" search. That search
     * meant H teleported you into whichever skyscraper happened to be closest,
     * from the middle of the road, with no way to tell where a door was.
     */
    public toggleInterior(_world?: any) {
        if (!this.playerController || !this.characterMesh) return;

        if (this.isInteriorMode) {
            const label = this.currentInterior?.label ?? 'BUILDING';
            this.isInteriorMode = false;
            this.interiorGroup.visible = false;
            this.setExteriorVisible(true);
            this.playerController.setPosition(this.savedExteriorPos);
            // Free the interior's bodies — leaving them would pile up invisible
            // geometry in the physics world every time you walk into a shop.
            this.clearInterior();
            this.interiorGuide.hide();
            this.log(`EXITED ${label}.`);
            return;
        }

        const marker: Marker | null = this.markers.active;
        if (!marker) {
            const near = this.markers.nearest(this.characterMesh.position);
            this.log(near
                ? `NO DOOR HERE. NEAREST IS ${near.marker.label} — ${Math.round(near.dist)}m.`
                : 'NO DOOR HERE. LOOK FOR A YELLOW MARKER.');
            return;
        }

        if (marker.action === 'garage') {
            (window as any).showGarage?.();
            this.log('GARAGE OPEN.');
            return;
        }

        const kind: InteriorKind = marker.payload?.kind ?? 'office';
        // Shops are single-storey; towers get a few floors and a stairwell.
        const floors = isShop(kind) ? 1 : 3 + Math.floor(Math.random() * 3);

        this.isInteriorMode = true;
        const t = this.playerController.body.translation();
        this.savedExteriorPos.set(t.x, t.y, t.z);
        this.loadInterior(kind, floors);
        this.interiorGroup.visible = true;
        this.setExteriorVisible(false);

        const spawn = this.currentInterior!.spawn;
        this.playerController.setPosition(new THREE.Vector3(spawn.x, spawn.y + Renderer.INTERIOR_Y, spawn.z));
        this.log(`ENTERED: ${this.currentInterior!.label}${floors > 1 ? ` — ${floors} FLOORS, TAKE THE STAIRS WEST` : ''} — [H] to exit`);
        this.notify(`🏢 ${this.currentInterior!.label}`);
        this.interiorGuide.show(this.currentInterior!.label, kind, floors);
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
        // 0 pistol · 1 SMG · 2 plasma · 3 rocket · 4 fists(melee)
        const idx = this.currentWeaponIndex;
        if (idx === 4) { this.meleeAttack(); return true; }
        const spec: Record<number, { proj: 'plasma' | 'rocket' | 'bullet', flash: number, shake: number, wanted: number }> = {
            0: { proj: 'bullet', flash: 0xffdd66, shake: 0.18, wanted: 0.3 },
            1: { proj: 'bullet', flash: 0xffaa33, shake: 0.12, wanted: 0.4 },
            2: { proj: 'plasma', flash: 0x00ffff, shake: 0.2,  wanted: 0.5 },
            3: { proj: 'rocket', flash: 0xffaa00, shake: 0.5,  wanted: 1.0 },
        };
        const s = spec[idx]; if (!s) return true;
        // Rate of fire is owned by the aim system, so click-spam and hold-to-fire
        // both obey the same cadence.
        if (!this.aim.canFire()) return false;
        this.aim.noteShot();
        this.muzzleFlash.intensity = 20; this.muzzleFlash.color.setHex(s.flash);
        setTimeout(() => this.muzzleFlash.intensity = 0, 50);
        this.shakeIntensity = s.shake;
        this.spawnProjectile(s.proj);
        (window as any).__GAME_UI__?.playSFX(idx === 3 ? 'explosion' : 'shot');
        this.wantedLevel = Math.min(5, this.wantedLevel + s.wanted);
        this.wantedDecayTimer = 0;
        return true;
    }

    // Per-type XZ scale — geometry widths vary widely, these normalise footprints
    // to sensible fractions of the 125-unit city block.
    private static readonly BLDG_XZ: Partial<Record<BuildingType, number>> = {
        // Phase 3/5/12/19 — footprints sized against the 125-unit city block.
        [BuildingType.PowerPlant]:  4,
        [BuildingType.SolarFarm]:   4,
        [BuildingType.FusionPlant]: 4,
        [BuildingType.Housing]:     4,
        [BuildingType.Arcology]:    3,
        [BuildingType.TransitHub]:  3,
        [BuildingType.AGICore]:     3,
        [BuildingType.DataCenter]:       3,   // geo 40w → 120 w  (wide flat warehouse)
        [BuildingType.GPUCluster]:       5,   // geo 12w → 60 w
        [BuildingType.ResearchLab]:      5,   // geo  8w → 40 w  (capsule)
        [BuildingType.SmallModel]:       5,   // geo 11w → 55 w
        [BuildingType.MediumModel]:      5,
        [BuildingType.LLMTower]:         4,   // geo 20w → 80 w  (slender tower)
        [BuildingType.VLMVilla]:         5,   // geo  8w → 40 w
        [BuildingType.InferenceFactory]: 3,   // geo 30w → 90 w  (industrial sprawl)
        [BuildingType.AgentHub]:         4,   // geo 15w → 60 w  (dome)
        [BuildingType.SingularityNexus]: 3,   // geo 25w → 75 w
        [BuildingType.GunStore]:         5,
        [BuildingType.Landmark]:         3,   // geo 20w → 60 w
    };

    private updateBuildings(world: any) {
        const ents = this.renderQuery(world);
        this.instancedMeshes.forEach(m => m.count = 0);
        const counts = new Map<BuildingType, number>();
        for (let i = 0; i < ents.length; i++) {
            const eid = ents[i];
            const type = Renderable.type[eid] as BuildingType;
            const mesh = this.instancedMeshes.get(type);
            if (!mesh) continue;
            const idx = counts.get(type) || 0;
            this.dummy.position.set(Position.x[eid], Position.y[eid], Position.z[eid]);
            const sy  = VisualSettings.scaleY[eid] || 2;
            const sxz = Renderer.BLDG_XZ[type] ?? 5;
            this.dummy.scale.set(sxz, sy, sxz);
            this.dummy.rotation.y = 0;
            this.dummy.updateMatrix();
            mesh.setMatrixAt(idx, this.dummy.matrix);
            counts.set(type, idx + 1);
            mesh.count = idx + 1;
        }
        this.instancedMeshes.forEach(m => { m.instanceMatrix.needsUpdate = true; });
    }

    private updateLife(dt: number) {
        let pI = 0, cI = 0;
        const playerPos = this.characterMesh?.position.clone() || new THREE.Vector3();
        const redLight = this.updateTraffic(dt);

        // Chain reactions from an earlier blast, on their fuse.
        for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
            const b = this.pendingBlasts[i];
            b.t -= dt;
            if (b.t <= 0) {
                this.pendingBlasts.splice(i, 1);
                this.detonateVehicle(b.v, false);
            }
        }

        // Traffic runs people over. Fast cars kill; slow ones knock aside.
        //
        // This used to be a nested loop over every car against every pedestrian
        // — roughly 330,000 distance tests a frame, and the single largest
        // cost in the update. Pedestrians are bucketed into a coarse grid once,
        // then each car only tests the handful in its own cell.
        const HASH_CELL = 24;
        const buckets = new Map<number, any[]>();
        const keyOf = (x: number, z: number) =>
            (Math.floor(x / HASH_CELL) & 0xffff) * 65536 + (Math.floor(z / HASH_CELL) & 0xffff);
        for (const c of this.citizenData) {
            if (c.isDead) continue;
            const k = keyOf(c.pos.x, c.pos.z);
            const list = buckets.get(k);
            if (list) list.push(c); else buckets.set(k, [c]);
        }

        for (const v of this.vehicleData) {
            if (v.isDead) continue;
            const speed = v.vel.length();
            if (speed < 6) continue;
            const list = buckets.get(keyOf(v.pos.x, v.pos.z));
            if (!list) continue;
            for (const c of list) {
                if (c.isDead) continue;
                if (c.pos.distanceToSquared(v.pos) > 12) continue;
                c.health -= speed * 2.4 * dt * 60;
                c.pos.addScaledVector(v.vel.clone().normalize(), 6);
                if (c.health <= 0) {
                    c.isDead = true;
                    c.deathTimer = 0;
                    this.createImpactFX(c.pos.clone().setY(1.4), 'blood');
                }
            }
        }
        this.vehicleData.forEach(d => {
            if (d.isDead) return;
            // Yield at red lights: brake on the approach to a junction.
            let brake = 1;
            if (redLight && !d.isPolice) {
                const G = RoadBuilder.GRID;
                const along = d.axis === 'x' ? d.pos.x : d.pos.z;
                const toJunction = Math.abs(along - Math.round(along / G) * G);
                if (toJunction < 22) brake = 0.04;
            }
            this.driveVehicle(d, dt, brake);

            if (!this.isInteriorMode && this.playerController && d.pos.distanceTo(playerPos) < 4.0) {
                this.playerHealth -= 10;
                if (this.playerHealth <= 0) {
                    this.playerHealth = 100;
                    this.playerController.setPosition(this.house.doorstep.clone().setY(4));
                }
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
        const citCounters = new Array(this.citizenMeshes.length).fill(0);
        this.citizenData.forEach(c => {
            if (c.isDead) {
                c.deathTimer += dt;
                const fall = Math.min(c.deathTimer * 5, Math.PI / 2);
                this.dummy.position.set(c.pos.x, 0.5 - Math.sin(fall) * 0.5, c.pos.z);
                this.dummy.rotation.set(-fall, c.rot, 0);
                this.dummy.scale.setScalar(c.deathTimer > 5 ? Math.max(0, 1 - (c.deathTimer - 5)) : 1);
            } else {
                // Walk the pavement. At a junction there is a chance of turning
                // the corner onto the crossing street, which is what makes the
                // crowd look like it is going somewhere.
                const G = RoadBuilder.GRID;
                const before = c.axis === 'x' ? c.pos.x : c.pos.z;
                const after = before + c.speed * c.dir * dt;
                if (Math.floor(before / G) !== Math.floor(after / G) && Math.random() < 0.25) {
                    const junction = Math.round(after / G) * G;
                    const oldLine = c.line;
                    c.axis = c.axis === 'x' ? 'z' : 'x';
                    c.line = junction;
                    c.dir = Math.random() < 0.5 ? 1 : -1;
                    if (c.axis === 'x') { c.pos.x = oldLine; c.pos.z = c.line + c.off; }
                    else { c.pos.z = oldLine; c.pos.x = c.line + c.off; }
                } else if (c.axis === 'x') {
                    c.pos.x = after; c.pos.z = c.line + c.off;
                } else {
                    c.pos.z = after; c.pos.x = c.line + c.off;
                }
                // Turn back at the edge of the street grid.
                if (Math.abs(after) > ROAD_RANGE) c.dir = -c.dir;
                c.rot = c.axis === 'x' ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2)
                                       : (c.dir > 0 ? 0 : Math.PI);
                // Push away from player
                if (!this.isInteriorMode && this.playerController && c.pos.distanceTo(playerPos) < 2.0) {
                    const push = new THREE.Vector3().subVectors(c.pos, playerPos).normalize();
                    c.pos.add(push.multiplyScalar(0.8));
                    c.rot += Math.PI + (Math.random() - 0.5);
                }
                const bob = Math.sin(performance.now() * 0.006 + c.pos.x) * 0.08;
                this.dummy.position.set(c.pos.x, 0.5 + bob, c.pos.z);
                this.dummy.rotation.set(0, c.rot, 0);
                this.dummy.scale.setScalar(1);
            }
            this.dummy.updateMatrix();
            const cm = this.citizenMeshes[c.mi];
            if (cm) {
                const idx = citCounters[c.mi]++;
                if (idx < cm.mesh.count) cm.mesh.setMatrixAt(idx, this.dummy.matrix);
            }
        });
        this.citizenMeshes.forEach(cm => { cm.mesh.instanceMatrix.needsUpdate = true; });
    }

    public update(world: any) {
        if (this.prevTime === 0) this.prevTime = performance.now();
        this.frames++; const now = performance.now();
        if (now >= this.prevTime + 1000) { this.fps = Math.round((this.frames*1000)/(now-this.prevTime)); this.frames=0; this.prevTime=now; }
        const dt = Math.min(0.1, this.clock.getDelta());

        // Touch look is accumulated by MobileControls between frames and spent
        // here, so a fast swipe turns by its full distance rather than by
        // whatever happened to land on the last event.
        if (this.mobile) {
            // getComputedStyle forces a layout read, so the panel check runs a
            // few times a second rather than every frame.
            this.padCheckTimer -= dt;
            if (this.padCheckTimer <= 0) {
                this.padCheckTimer = 0.25;
                const show = this.touchPadShouldShow();
                if (show !== this.padVisible) { this.padVisible = show; this.mobile.setVisible(show); }
            }
            if (this.isFPSMode) {
                const look = takeLookDelta();
                if (look.x || look.y) this.applyLook(look.x, look.y, 0.0042);
            }
        }

        if (this.physics) {
            // Rapier integrates at a fixed 1/60 internally. Calling step() once
            // per rendered frame therefore ran the simulation at whatever the
            // display did — slow motion under load, fast-forward on a 144Hz
            // panel. An accumulator decouples the two, which is most of what
            // "smoothness" means here.
            this.physicsAccumulator = Math.min(this.physicsAccumulator + dt, 0.25);
            let steps = 0;
            while (this.physicsAccumulator >= Renderer.PHYSICS_STEP && steps < 5) {
                this.physics.step(Renderer.PHYSICS_STEP);
                this.physicsAccumulator -= Renderer.PHYSICS_STEP;
                steps++;
            }
            for (let i = this.projectiles.length-1; i>=0; i--) {
                const p = this.projectiles[i]; p.life -= dt; const t = p.body.translation(); p.mesh.position.set(t.x, t.y, t.z);
                let impacted = p.life <= 0;
                this.citizenData.forEach(c => {
                    if (c.isDead || impacted) return;
                    // Hit box is generous vertically so body shots land on a
                    // walking figure rather than only on its waist.
                    if (p.mesh.position.distanceTo(new THREE.Vector3(c.pos.x, 1.2, c.pos.z)) < 1.6) {
                        const dmg = p.type==='plasma'?40 : p.type==='bullet'?34 : 100;
                        impacted = true; c.health -= dmg; this.createImpactFX(p.mesh.position, 'blood');
                        if (c.health<=0) c.isDead=true;
                        this.aim.registerHit(c.isDead);
                        this.aim.showDamage(c.pos, dmg, c.isDead);
                    }
                });
                this.vehicleData.forEach(v => {
                    if (v.isDead || impacted) return;
                    if (p.mesh.position.distanceTo(v.pos) < 3.0) {
                        const dmg = p.type==='plasma'?50 : p.type==='bullet'?30 : 150;
                        impacted = true; v.health -= dmg;
                        if (v.health <= 0) this.detonateVehicle(v);
                        else this.createImpactFX(p.mesh.position, 'spark');
                        this.aim.registerHit(v.isDead);
                        this.aim.showDamage(v.pos, dmg, v.isDead);
                    }
                });
                // Costumed NPCs are valid targets too — join the brawl or start one.
                if (!impacted && this.heroes) {
                    const dmg = p.type === 'plasma' ? 60 : p.type === 'bullet' ? 35 : 160;
                    const res = this.heroes.damageArea(p.mesh.position, 5, dmg);
                    if (res.hits > 0) {
                        impacted = true;
                        this.createImpactFX(p.mesh.position, 'spark');
                        this.aim.registerHit(res.kills > 0);
                        this.aim.showDamage(p.mesh.position, dmg, res.kills > 0);
                    }
                }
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

        // ── Island systems: sea, fleet, capes, powers ─────────────────
        const focus = this.characterMesh?.position ?? this.camera.position;
        // A storm raises the swell; boats and swimming read the same wave
        // function, so they all get rougher together.
        this.water.windScale = THREE.MathUtils.lerp(this.water.windScale, this.weather.seaState, 0.4 * dt);
        this.water.update(dt, focus);
        this.boats.update(dt, focus, this.cameraYaw);
        this.heroes.update(dt, focus, this.citizenData);
        this.powers.update(dt);
        this.aim.update(dt);
        // Hold-to-fire for automatic weapons. shoot() enforces the cadence, so
        // this never double-fires alongside the click handler in GameEngine.
        if (this.aim.isFiring && this.aim.isAutomatic && this.isFPSMode
            && !this.isInteriorMode && this.ridingBoatId < 0) {
            this.shoot();
        }
        this.updateBoatRide();
        this.updateSwimming();

        if (this.playerController && this.characterMesh) {
            this.playerController.update(dt, this.isFPSMode, this.cameraMode, () => { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); d.y=0; return d.normalize(); });
            this.playerGroup.position.copy(this.characterMesh.position);
            if (this.ridingPlane) { this.playerPlaneMesh.visible = true; this.playerPlaneMesh.position.copy(this.characterMesh.position); this.playerPlaneMesh.rotation.copy(this.characterMesh.rotation); this.characterMesh.visible = false; }
            else { this.playerPlaneMesh.visible = false; }

            // Driving: ride the car mesh — steer toward movement, hide the walker
            const driving = this.ridingCarId >= 0 && !this.ridingPlane;
            if (driving && this.playerCarMesh) {
                const vel = this.playerController.body.linvel();
                const sp = Math.hypot(vel.x, vel.z);
                const cp = this.characterMesh.position;
                this.playerCarMesh.position.set(cp.x, 0, cp.z);
                if (sp > 1.5) {
                    const targetYaw = Math.atan2(vel.x, vel.z);
                    this.playerCarMesh.rotation.y = THREE.MathUtils.lerp(this.playerCarMesh.rotation.y, targetYaw, 0.2);
                    // Body roll into turns for arcade feel
                    this.playerCarMesh.rotation.z = THREE.MathUtils.lerp(this.playerCarMesh.rotation.z, 0, 0.1);
                }
                this.playerCarMesh.scale.setScalar(2.2);
                this.characterMesh.visible = false;
            } else if (this.playerCarMesh) {
                this.playerCarMesh.scale.setScalar(1);
            }
            if (this.isFPSMode) {
                // Recoil rides on top of the player's own look angles, so a kick
                // never steals the aim — it decays straight back to where they
                // were pointing.
                const aimYaw = this.cameraYaw + this.aim.recoilYaw;
                const aimPitch = THREE.MathUtils.clamp(this.cameraPitch - this.aim.recoilPitch, -1.35, 1.35);

                if (this.cameraMode === CameraMode.FirstPerson) {
                    this.camera.position.set(0, 3.3, 0.2);
                    this.camera.rotation.order = 'YXZ';
                    this.camera.rotation.y = aimYaw;
                    this.camera.rotation.x = -aimPitch;
                    if (!this.ridingPlane) this.characterMesh.visible = false;
                } else {
                    if (!this.ridingPlane && !driving) this.characterMesh.visible = true;
                    // Sighting pulls the camera in over the shoulder.
                    const wantZoom = this.aim.isAds ? Math.min(this.targetZoomDistance, 6) : this.targetZoomDistance;
                    this.zoomDistance = THREE.MathUtils.lerp(this.zoomDistance, wantZoom, 0.12);

                    // Full spherical orbit. The old version pinned the camera to
                    // a fixed height and ignored pitch entirely, which meant you
                    // could not aim up at a flying hero or down off a pier.
                    const cp = Math.cos(aimPitch);
                    const dir = new THREE.Vector3(Math.sin(aimYaw) * cp, Math.sin(aimPitch), Math.cos(aimYaw) * cp);
                    const focus = new THREE.Vector3(0, 2.2, 0);
                    const shoulder = this.aim.isAds ? 1.1 : 0;
                    const right = new THREE.Vector3(Math.cos(aimYaw), 0, -Math.sin(aimYaw));
                    this.camera.position.copy(focus)
                        .addScaledVector(dir, -this.zoomDistance)
                        .addScaledVector(right, shoulder);
                    this.camera.lookAt(
                        this.playerGroup.position.x + right.x * shoulder,
                        this.playerGroup.position.y + 2.2,
                        this.playerGroup.position.z + right.z * shoulder);
                }
                if (this.shakeIntensity > 0) { this.camera.position.x += (Math.random()-0.5)*this.shakeIntensity; this.camera.position.y += (Math.random()-0.5)*this.shakeIntensity; this.shakeIntensity *= 0.9; if (this.shakeIntensity < 0.01) this.shakeIntensity = 0; }
            } else { if (this.characterMesh) this.characterMesh.visible = true; }
        }
        
        this.markers.update(dt, this.isInteriorMode ? null : this.characterMesh?.position ?? null);
        this.updateMinimap2D(world);
        this.updateProximityCard(world);
        this.updateStreetLamps();
        this.updateSpeechBubbles(dt);

        if (this.characterMesh && !this.isInteriorMode && this.promptEl) {
            const ge = (window as any).__GAME_ENGINE__;
            const parcel = ge?.landManager.getParcelAt(this.characterMesh.position.x, this.characterMesh.position.z);
            if (parcel && !parcel.owner) {
                this.promptEl.style.display = 'block';
                this.promptEl.innerText = `[E] PURCHASE PARCEL ($${parcel.price.toLocaleString()})`;
            } else {
                this.promptEl.style.display = 'none';
            }
        } else if (this.isInteriorMode && this.promptEl && this.currentInterior) {
            const t = this.playerController!.body.translation();
            const local = new THREE.Vector3(t.x, t.y - Renderer.INTERIOR_Y, t.z);

            // Which floor are we standing on? Highest slab at or below us.
            const heights = this.currentInterior.floorHeights;
            let floorIdx = 0;
            for (let i = 0; i < heights.length; i++) if (local.y >= heights[i] - 2) floorIdx = i;

            const nearExit = floorIdx === 0
                && local.distanceTo(this.currentInterior.exit) < 16;
            this.promptEl.style.display = nearExit ? 'block' : 'none';
            if (nearExit) this.promptEl.innerText = '[H] EXIT BUILDING';

            const card = document.getElementById('bic-name');
            const type = document.getElementById('bic-type');
            const action = document.getElementById('bic-action');
            const infoCard = document.getElementById('building-info-card');
            if (infoCard && card && type && action) {
                infoCard.style.display = 'block';
                card.innerText = this.currentInterior.label;
                type.innerText = this.currentInterior.floors > 1
                    ? `FLOOR ${floorIdx + 1} OF ${this.currentInterior.floors}`
                    : 'GROUND FLOOR';
                action.innerText = this.currentInterior.floors > 1
                    ? 'STAIRS ON THE WEST SIDE'
                    : '[H] EXIT';
                action.style.color = '#00ffaa';
            }
        }

        // ── Sky, sun and the day/night grade ──────────────────────────
        this.timeOfDay = (this.timeOfDay + dt * this.timeScale) % 24;
        const { isNight, isDusk } = this.updateSky(dt);

        // Distant skyline lights up at dusk like the city it backs.
        const skyGlow = isNight ? 0.85 : isDusk ? 0.35 : 0.04;
        this.skylineMats.forEach(m => {
            m.emissiveIntensity = THREE.MathUtils.lerp(m.emissiveIntensity, skyGlow, 0.015);
        });

        // Weather runs last: it scales whatever the day/night grade just set,
        // rather than being overwritten by it. Skipped while the camera is
        // underwater so it cannot fight the submerged fog.
        if (!this.isInteriorMode) this.weather.update(dt, this.characterMesh?.position ?? this.camera.position, isNight, !this.wasSubmerged);

        // FPS counter and clock in UI
        const clockEl = document.getElementById('clock-time');
        if (clockEl) {
            const h = Math.floor(this.timeOfDay);
            const m = Math.floor((this.timeOfDay - h) * 60);
            clockEl.innerText = `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}`;
        }
        const fpsEl = document.getElementById('fps-counter');
        if (fpsEl) fpsEl.innerText = `${this.fps} FPS`;
        const wxEl = document.getElementById('weather-status');
        if (wxEl) wxEl.innerText = this.weather.label;

        if (this.orbitControls.enabled) this.orbitControls.update();
        this.updateLabels();
        this.updateHeadlights();

        // Wanted level: decay over time, update HUD
        if (this.wantedLevel > 0) {
            this.wantedDecayTimer += dt;
            if (this.wantedDecayTimer >= 8) { this.wantedLevel = Math.max(0, this.wantedLevel - 0.5); this.wantedDecayTimer = 0; }
            if (this.wantedEl) {
                this.wantedEl.style.display = 'block';
                const stars = Math.ceil(this.wantedLevel);
                this.wantedEl.innerText = '★'.repeat(stars) + '☆'.repeat(5 - stars);
                this.wantedEl.style.color = this.wantedLevel >= 4 ? '#ff0000' : this.wantedLevel >= 2 ? '#ff8800' : '#ffdd00';
            }
        } else if (this.wantedEl) {
            this.wantedEl.style.display = 'none';
        }

        this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
        this.renderer.setScissorTest(false);
        this.composer.render();
    }
    /**
     * While aboard, the player is pinned to the deck each frame. PlayerMovement
     * stands down in boat mode, so nothing fights over the body's velocity.
     */
    private updateBoatRide() {
        if (this.ridingBoatId < 0 || !this.playerController) return;
        const deck = this.boats.deckPosition(this.ridingBoatId);
        if (!deck) { this.ridingBoatId = -1; return; }
        this.playerController.setPosition(deck);
        // Show the speedometer in the weapon slot while sailing.
        const label = this.boats.currentLabel;
        if (label) (window as any).__GAME_UI__?.setWeapon(`${label} · ${Math.round(this.boats.currentSpeed)} kn`);
    }

    /**
     * Detect open water under the player and publish the surface height so
     * PlayerMovement can swim. Also swaps in an underwater fog when the camera
     * itself dips below the waves.
     */
    private updateSwimming() {
        if (!this.characterMesh || this.ridingBoatId >= 0 || this.isInteriorMode) {
            this.isSwimming = false;
            this.restoreFog();
            return;
        }

        const p = this.characterMesh.position;
        this.swimSurfaceY = this.water.getWaveHeight(p.x, p.z);
        // Swim the moment you are actually in water, rather than only once you
        // are 30 units past the shoreline. isWater() draws a square boundary for
        // the map and the boats; for the player what matters is whether the
        // ground beneath their feet is under the waves. That makes wading off
        // the beach turn into a swim exactly where the water gets deep.
        const groundY = terrainHeight(p.x, p.z);
        const depth = this.swimSurfaceY - groundY;

        // Swimming now starts the moment the water reaches the player rather
        // than once they are more than a metre deep — walking into the sea used
        // to keep the ground gait until the shelf dropped away, which looked
        // like strolling along the seabed. The two thresholds give the
        // transition hysteresis so standing exactly at the waterline does not
        // flicker between swim and walk every frame.
        const feetUnder = p.y < this.swimSurfaceY - 0.25;
        const enterDepth = this.isSwimming ? 0.3 : 0.7;
        const wasSwimming = this.isSwimming;
        this.isSwimming = feetUnder && depth > enterDepth;

        if (this.isSwimming && this.powers?.isFlying) this.isSwimming = false;

        if (this.isSwimming && !wasSwimming) {
            this.createSplashFX(new THREE.Vector3(p.x, this.swimSurfaceY, p.z));
            this.log('IN THE WATER — SWIMMING. SPACE TO SURFACE, W TO CROSS.');
        } else if (!this.isSwimming && wasSwimming) {
            this.createSplashFX(new THREE.Vector3(p.x, this.swimSurfaceY, p.z));
        }

        // Camera-level check drives the underwater grade.
        const camY = this.camera.getWorldPosition(new THREE.Vector3()).y;
        const submerged = this.isSwimming && camY < this.swimSurfaceY;
        if (submerged && !this.wasSubmerged) {
            this.baseFog = this.scene.fog;
            this.scene.fog = new THREE.FogExp2(0x0a4a5e, 0.012);
            this.log('SUBMERGED — SPACE TO SURFACE.');
        } else if (!submerged && this.wasSubmerged) {
            this.restoreFog();
        }
        this.wasSubmerged = submerged;
    }

    private restoreFog() {
        if (this.wasSubmerged && this.baseFog) {
            this.scene.fog = this.baseFog;
            this.baseFog = null;
        }
        this.wasSubmerged = false;
    }

    /**
     * Sun, sky and the day/night colour grade.
     *
     * Everything is driven continuously from the sun's elevation rather than
     * from three hard time-of-day buckets, so dawn and dusk actually sweep
     * through instead of snapping. Night is a genuinely black sky with stars;
     * midday is a bright blue one.
     *
     * Vice mode is a *tint* applied on top. It used to hard-set the sun to 78°
     * every frame, which pinned the world at permanent sunset and made the
     * entire day/night cycle dead code.
     */
    /**
     * Re-bake the sky into an environment map.
     *
     * Baking is far too slow to do per frame, and the sky barely moves between
     * frames anyway, so updateSky() calls this on a timer. The bake runs against
     * a private scene holding only a copy of the sky dome — pointing PMREM at
     * the live scene would try to render the entire city into a cube map.
     */
    private refreshEnvironment() {
        const src = this.sky.material.uniforms as any;
        const dst = this.envSky.material.uniforms as any;
        ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'].forEach(k => {
            if (src[k] && dst[k]) dst[k].value = src[k].value;
        });
        dst['sunPosition'].value.copy(src['sunPosition'].value);

        const prev = this.envTarget;
        this.envTarget = this.pmrem.fromScene(this.envScene);
        this.envTexture = this.envTarget.texture;
        // Indoors the scene is sealed: applying a sky reflection in there would
        // light the room with the weather outside.
        if (!this.isInteriorMode) this.scene.environment = this.envTexture;
        // Keeping the old target alive would leak a render target every bake.
        prev?.dispose();
    }

    private updateSky(dt: number): { isNight: boolean; isDusk: boolean } {
        // Sun elevation in degrees: -70 (midnight) to +70 (noon).
        const sunEl = Math.sin((this.timeOfDay / 24) * Math.PI * 2 - Math.PI / 2) * 70;
        this.sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - sunEl), THREE.MathUtils.degToRad(180));
        this.sky.material.uniforms['sunPosition'].value.copy(this.sun);

        // Keep the (deliberately tight) shadow box centred on the player, and
        // aim the key light down the real sun vector so shadows swing round
        // through the day instead of being frozen.
        const focus = this.characterMesh?.position ?? this.camera.getWorldPosition(new THREE.Vector3());
        this.dirLight.position.copy(focus).addScaledVector(this.sun, 700);
        this.dirLight.target.position.copy(focus);
        this.dirLight.target.updateMatrixWorld();

        // 0 = full night, 1 = full day, with a soft band through the horizon.
        const day = THREE.MathUtils.clamp((sunEl + 8) / 20, 0, 1);
        // Peaks at the horizon — this is what makes sunrise and sunset read.
        const golden = Math.max(0, 1 - Math.abs(sunEl) / 16);
        const isNight = sunEl < -3;
        const isDusk = !isNight && sunEl < 14;

        // ── Sky dome ──────────────────────────────────────────────────
        const u = this.sky.material.uniforms as any;
        const cover = THREE.MathUtils.clamp(this.weather ? this.weather.windStrength / 62 : 0, 0, 1);
        // Rayleigh is what gives the sky its blue. Dropping it to almost zero
        // at night is what actually makes the sky black rather than navy.
        const wantRayleigh = THREE.MathUtils.lerp(0.06, 2.6 - cover * 1.4, day) + golden * 1.6;
        const wantTurbidity = THREE.MathUtils.lerp(1.2, 6 + cover * 12, day) + golden * 4;
        const wantMie = THREE.MathUtils.lerp(0.002, 0.006, day) + golden * 0.012;
        const k = Math.min(1, 2.5 * dt);
        u['rayleigh'].value = THREE.MathUtils.lerp(u['rayleigh'].value, wantRayleigh, k);
        u['turbidity'].value = THREE.MathUtils.lerp(u['turbidity'].value, wantTurbidity, k);
        u['mieCoefficient'].value = THREE.MathUtils.lerp(u['mieCoefficient'].value, wantMie, k);

        // Stars fade in as the sky darkens — visible dots at noon look wrong.
        if (this.stars) {
            const sm = this.stars.material as THREE.PointsMaterial;
            sm.opacity = THREE.MathUtils.lerp(sm.opacity, (1 - day) * 0.9, k);
            this.stars.visible = sm.opacity > 0.02;
        }

        // ── Lights ────────────────────────────────────────────────────
        const lk = Math.min(1, 1.6 * dt);
        const sunColour = new THREE.Color().setHSL(
            THREE.MathUtils.lerp(0.055, 0.11, day),           // orange → warm white
            THREE.MathUtils.lerp(0.75, 0.22, day),
            THREE.MathUtils.lerp(0.42, 0.72, day));
        const skyColour = new THREE.Color().setHSL(0.6, 0.45, THREE.MathUtils.lerp(0.07, 0.55, day));

        // Ambient and hemisphere are deliberately weak now that the sky is also
        // lighting the scene through scene.environment. Stacking a strong
        // ambient on top of image-based lighting is what flattened the daytime
        // frame into that washed-out, shadowless look.
        // Strong key, weak fill. Contrast is what makes light read as solid;
        // a big ambient term just flattens everything to the same value and is
        // why the frame looked blown out even after the exposure came down.
        this.dirLight.intensity = THREE.MathUtils.lerp(this.dirLight.intensity, 0.03 + day * 2.0, lk);
        this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 0.05 + day * 0.20, lk);
        this.ambientLight.intensity = THREE.MathUtils.lerp(this.ambientLight.intensity, 0.03 + day * 0.05, lk);
        this.dirLight.color.lerp(sunColour, lk);
        this.hemiLight.color.lerp(skyColour, lk);
        this.ambientLight.color.lerp(skyColour.clone().multiplyScalar(0.5), lk);
        // No environmentIntensity control here: three 0.160 predates it, and it
        // is not needed — the env map is baked from the sky, so it darkens on
        // its own as the sun goes down.

        // Neon district glow is a night effect only.
        this.neonGlows.forEach(g => {
            g.light.intensity = THREE.MathUtils.lerp(g.light.intensity, g.base * (1 - day), lk);
        });

        // Exposure opens up at night so neon reads without blowing out the day.
        this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
            this.renderer.toneMappingExposure, THREE.MathUtils.lerp(1.55, 0.62, day), lk);

        // Bloom is a neon-at-night effect. At noon it just fogs the whole frame,
        // so the threshold climbs and the strength drops as the sun comes up.
        if (this.bloomPass) {
            this.bloomPass.strength = THREE.MathUtils.lerp(this.bloomPass.strength, 0.52 - day * 0.36, lk);
            this.bloomPass.threshold = THREE.MathUtils.lerp(this.bloomPass.threshold, 0.72 + day * 0.24, lk);
        }

        if (this.isInteriorMode) {
            this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
                this.renderer.toneMappingExposure, 1.0, lk);
        }

        // Publish daylight so WeatherSystem can grade its fog for the time of
        // day: a purple night haze at noon was reading as a permanent dusk.
        this.daylight = day;

        // Re-bake the sky into the environment map a few times a minute.
        // Skipped indoors: the bake is not cheap, and nothing in a sealed room
        // is lit by the sky anyway.
        this.envRefreshTimer -= dt;
        if (this.envRefreshTimer <= 0 && !this.isInteriorMode) {
            this.envRefreshTimer = 4;
            this.refreshEnvironment();
        }

        // Windows and neon light up as the sun goes down.
        const glow = THREE.MathUtils.lerp(1.25, 0.12, day);
        this.instancedMeshes.forEach(m => {
            const mat = m.material as THREE.MeshStandardMaterial;
            mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, glow, 0.02);
        });

        // ── Vice tint, layered on top rather than replacing the cycle ──
        if (this.viceMode) {
            this.dirLight.color.lerp(new THREE.Color(0xff7a44), 0.05);
            this.hemiLight.color.lerp(new THREE.Color(0xff9b5a), 0.05);
            this.ambientLight.color.lerp(new THREE.Color(0xff9b6a), 0.04);
            this.renderer.toneMappingExposure *= 1.05;
        }

        return { isNight, isDusk };
    }

    // ── Street Lamps ──────────────────────────────────────────────────
    private setupStreetLamps() {
        // Lamp post geometry: cylinder pole + sphere head
        const poleGeo = new THREE.CylinderGeometry(0.3, 0.4, 12, 6);
        poleGeo.translate(0, 6, 0);
        const headGeo = new THREE.SphereGeometry(1.2, 8, 6);
        headGeo.translate(0, 12.8, 0);
        const armGeo = new THREE.CylinderGeometry(0.15, 0.15, 4, 6);
        armGeo.rotateZ(Math.PI / 2);
        armGeo.translate(2, 12, 0);
        // Simple combined: just use the pole+head box
        const lampGeo = new THREE.CylinderGeometry(0.3, 0.4, 14, 6);
        lampGeo.translate(0, 7, 0);
        const lampMat = new THREE.MeshStandardMaterial({ color: 0x888899, metalness: 0.9, roughness: 0.2 });
        const headMat = new THREE.MeshStandardMaterial({ color: 0xffeeaa, emissive: 0xffdd88, emissiveIntensity: 2.0 });

        const GRID = 125;
        const RANGE = 1500;
        const positions: [number, number][] = [];
        for (let x = -RANGE; x <= RANGE; x += GRID) {
            for (let z = -RANGE; z <= RANGE; z += GRID) {
                positions.push([x, z]);
            }
        }

        // Instanced lamp poles
        this.streetLampMesh = new THREE.InstancedMesh(lampGeo, lampMat, positions.length);
        const headMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1.0, 8, 6), headMat, positions.length);

        positions.forEach(([x, z], i) => {
            this.dummy.position.set(x + 6, 0, z + 6);
            this.dummy.rotation.set(0, 0, 0);
            this.dummy.scale.setScalar(1);
            this.dummy.updateMatrix();
            this.streetLampMesh.setMatrixAt(i, this.dummy.matrix);
            this.dummy.position.set(x + 6, 14, z + 6);
            this.dummy.updateMatrix();
            headMesh.setMatrixAt(i, this.dummy.matrix);
        });

        this.streetLampMesh.instanceMatrix.needsUpdate = true;
        headMesh.instanceMatrix.needsUpdate = true;
        this.streetLampMesh.castShadow = true;
        this.scene.add(this.streetLampMesh, headMesh);

        // Point lights at a subset of lamp positions (every 2nd, near player zone)
        let lightCount = 0;
        for (let x = -500; x <= 500; x += GRID * 2) {
            for (let z = -500; z <= 500; z += GRID * 2) {
                if (lightCount >= 50) break;
                const pl = new THREE.PointLight(0xffdd88, 8, 80);
                pl.position.set(x + 6, 14, z + 6);
                this.scene.add(pl);
                this.streetLampLights.push(pl);
                lightCount++;
            }
        }
    }

    // ── GTA-style Canvas Minimap ──────────────────────────────────────
    private readonly TYPE_COLORS: Record<number, string> = {
        1: '#00ffff', 2: '#ffaa00', 3: '#00ff88', 4: '#8888ff', 5: '#aa44ff',
        6: '#ff00ff', 7: '#e056fd', 8: '#686de0', 9: '#badc58', 10: '#ffffff',
        11: '#ff3333', 12: '#f1c40f',
    };

    private updateMinimap2D(world: any) {
        this.minimapFrame++;
        if (this.minimapFrame % 2 !== 0) return; // every 2 frames
        if (!this.minimapCtx) {
            const canvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
            if (!canvas) return;
            this.minimapCtx = canvas.getContext('2d');
        }
        const ctx = this.minimapCtx!;
        if (!ctx) return;
        const W = ctx.canvas.width, H = ctx.canvas.height;
        const cx = W / 2, cy = H / 2;
        const R = Math.min(cx, cy) - 2;
        const RANGE = 700;
        const scale = R / RANGE;
        const playerPos = this.characterMesh?.position ?? new THREE.Vector3();

        ctx.clearRect(0, 0, W, H);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.clip();

        // Background — open sea, then the sand ring, then the city plate.
        // The island is a square, so three rects reproduce it exactly.
        ctx.fillStyle = '#0b3550';
        ctx.fillRect(0, 0, W, H);
        const box = (half: number, fill: string) => {
            const x0 = cx + (-half - playerPos.x) * scale;
            const y0 = cy + (-half - playerPos.z) * scale;
            ctx.fillStyle = fill;
            ctx.fillRect(x0, y0, half * 2 * scale, half * 2 * scale);
        };
        box(WORLD.MOUNT_START, '#0b3550');          // bay
        box(WORLD.COAST_END, '#12506b');            // shallows
        box(WORLD.SHORE, '#c9b783');                // wet sand
        box(WORLD.BEACH_START, '#030a06');          // city plate

        // Road grid
        const BS = 125;
        const gx0 = Math.floor((playerPos.x - RANGE) / BS) * BS;
        const gz0 = Math.floor((playerPos.z - RANGE) / BS) * BS;
        ctx.strokeStyle = 'rgba(0,180,90,0.12)';
        ctx.lineWidth = 1;
        for (let gx = gx0; gx < playerPos.x + RANGE + BS; gx += BS) {
            const sx = cx + (gx - playerPos.x) * scale;
            ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
        }
        for (let gz = gz0; gz < playerPos.z + RANGE + BS; gz += BS) {
            const sy = cy + (gz - playerPos.z) * scale;
            ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke();
        }

        // Road lines (highlighted at block boundaries)
        ctx.strokeStyle = 'rgba(0,220,110,0.22)';
        ctx.lineWidth = 2;
        for (let gx = gx0; gx < playerPos.x + RANGE + BS; gx += BS) {
            const sx = cx + (gx - playerPos.x) * scale;
            ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
        }
        for (let gz = gz0; gz < playerPos.z + RANGE + BS; gz += BS) {
            const sy = cy + (gz - playerPos.z) * scale;
            ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke();
        }

        // ECS buildings
        if (world) {
            const ents = this.renderQuery(world);
            for (let i = 0; i < ents.length; i++) {
                const eid = ents[i];
                const bx = Position.x[eid] - playerPos.x;
                const bz = Position.z[eid] - playerPos.z;
                if (Math.abs(bx) > RANGE || Math.abs(bz) > RANGE) continue;
                const sx = cx + bx * scale;
                const sy = cy + bz * scale;
                const col = this.TYPE_COLORS[Renderable.type[eid]] ?? '#ffffff';
                ctx.fillStyle = col;
                ctx.shadowColor = col;
                ctx.shadowBlur = 5;
                ctx.fillRect(sx - 4, sy - 4, 8, 8);
            }
        }
        ctx.shadowBlur = 0;

        // Neural Landmarks (yellow stars)
        NeuralLandmarks.forEach(l => {
            const bx = l.pos.x - playerPos.x;
            const bz = l.pos.z - playerPos.z;
            if (Math.abs(bx) > RANGE || Math.abs(bz) > RANGE) return;
            const sx = cx + bx * scale, sy = cy + bz * scale;
            ctx.fillStyle = '#f1c40f';
            ctx.shadowColor = '#f1c40f'; ctx.shadowBlur = 8;
            ctx.beginPath();
            for (let j = 0; j < 5; j++) {
                const a = (j * 4 / 5) * Math.PI - Math.PI / 2;
                const r2 = j % 2 === 0 ? 6 : 3;
                if (j === 0) ctx.moveTo(sx + Math.cos(a) * r2, sy + Math.sin(a) * r2);
                else ctx.lineTo(sx + Math.cos(a) * r2, sy + Math.sin(a) * r2);
            }
            ctx.closePath(); ctx.fill();
            ctx.shadowBlur = 0;
        });

        // Traffic dots (first 80)
        for (let i = 0; i < Math.min(80, this.vehicleData.length); i++) {
            const v = this.vehicleData[i];
            const bx = v.pos.x - playerPos.x, bz = v.pos.z - playerPos.z;
            if (Math.abs(bx) > RANGE || Math.abs(bz) > RANGE) continue;
            ctx.fillStyle = v.isPolice ? '#5577ff' : 'rgba(220,220,220,0.7)';
            ctx.fillRect(cx + bx * scale - 1, cy + bz * scale - 1, 2, 2);
        }

        // Citizens dots
        for (let i = 0; i < Math.min(120, this.citizenData.length); i++) {
            const c = this.citizenData[i];
            if (c.isDead) continue;
            const bx = c.pos.x - playerPos.x, bz = c.pos.z - playerPos.z;
            if (Math.abs(bx) > RANGE || Math.abs(bz) > RANGE) continue;
            ctx.fillStyle = 'rgba(160,255,160,0.45)';
            ctx.fillRect(cx + bx * scale - 0.5, cy + bz * scale - 0.5, 1, 1);
        }

        // Boats out on the water
        this.boats?.forEachBoat((bx, bz, _kind, isPlayer) => {
            const dx = bx - playerPos.x, dz = bz - playerPos.z;
            if (Math.abs(dx) > RANGE || Math.abs(dz) > RANGE) return;
            ctx.fillStyle = isPlayer ? '#ffffff' : 'rgba(200,240,255,0.8)';
            ctx.fillRect(cx + dx * scale - 1.5, cy + dz * scale - 1.5, 3, 3);
        });

        // Heroes and villains — the blips worth reacting to, so they glow
        this.heroes?.forEachAgent((hx, hz, villain, down) => {
            if (down) return;
            const dx = hx - playerPos.x, dz = hz - playerPos.z;
            if (Math.abs(dx) > RANGE || Math.abs(dz) > RANGE) return;
            ctx.fillStyle = villain ? '#ff3b3b' : '#4fd8ff';
            ctx.shadowColor = ctx.fillStyle as string;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(cx + dx * scale, cy + dz * scale, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
        });

        // Waypoint set on the world map
        const wp = this.worldMap.waypoint;
        if (wp) {
            const dx = THREE.MathUtils.clamp(wp.x - playerPos.x, -RANGE, RANGE);
            const dz = THREE.MathUtils.clamp(wp.z - playerPos.z, -RANGE, RANGE);
            ctx.strokeStyle = '#ff3bd0';
            ctx.shadowColor = '#ff3bd0';
            ctx.shadowBlur = 8;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx + dx * scale, cy + dz * scale, 5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.shadowBlur = 0;
        }

        // Player heading arrow
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        const heading = Math.atan2(camDir.x, camDir.z);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(heading) * 9, cy + Math.cos(heading) * 9);
        ctx.lineTo(cx + Math.sin(heading + 2.5) * 4, cy + Math.cos(heading + 2.5) * 4);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + Math.sin(heading - 2.5) * 4, cy + Math.cos(heading - 2.5) * 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();

        // Border ring
        ctx.strokeStyle = 'rgba(0,220,110,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
        // Outer dark ring
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(cx, cy, R + 3, 0, Math.PI * 2); ctx.stroke();

        // Cardinals
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('N', cx, 11);
        ctx.fillText('S', cx, H - 2);
        ctx.textAlign = 'left'; ctx.fillText('W', 3, cy + 4);
        ctx.textAlign = 'right'; ctx.fillText('E', W - 3, cy + 4);
    }

    // ── Full world map (terrain, sea, mountains, waypoints) ───────────
    /**
     * Toggle the world map. All the drawing lives in ui/WorldMap, which
     * rasterises the same height field the 3D world uses, so the map shows the
     * real coastline and ridges rather than a hand-drawn approximation.
     */
    public openCityMap(world?: any) {
        this.worldMap.toggle(this.buildMapContext(world));
    }

    /** Snapshot of everything the map needs to draw this frame. */
    private buildMapContext(world?: any): MapContext {
        const w = world ?? (window as any).__GAME_ENGINE__?.world;
        const pos = this.characterMesh?.position ?? new THREE.Vector3();
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);

        return {
            playerX: pos.x,
            playerZ: pos.z,
            heading: Math.atan2(camDir.x, camDir.z),
            forEachBuilding: (fn) => {
                if (!w) return;
                const ents = this.renderQuery(w);
                for (let i = 0; i < ents.length; i++) {
                    const eid = ents[i];
                    // The active map layer decides the colour; 'normal' passes
                    // the per-type palette through unchanged.
                    const base = this.TYPE_COLORS[Renderable.type[eid]] ?? '#ffffff';
                    fn(Position.x[eid], Position.z[eid],
                       colourFor(this.worldMap.layer, eid, base));
                }
            },
            forEachLandmark: (fn) => NeuralLandmarks.forEach(l => fn(l.pos.x, l.pos.z, l.name)),
            forEachBoat: (fn) => this.boats.forEachBoat((x, z, _kind, isPlayer) => fn(x, z, isPlayer)),
            forEachHero: (fn) => this.heroes.forEachAgent(fn),
        };
    }

    // ── Building proximity info card ──────────────────────────────────
    /**
     * The on-screen door card.
     *
     * Reads the marker system, so what the card says and what H actually does
     * can never disagree. Standing in a marker turns the ENTER button live;
     * outside one you get a distance to the nearest door instead.
     */
    private updateProximityCard(_world?: any) {
        const card = document.getElementById('building-info-card');
        const hint = document.getElementById('building-dist-hint');
        const btn = document.getElementById('btn-enter-building') as HTMLButtonElement | null;
        const enterBtn = document.getElementById('marker-enter-btn') as HTMLButtonElement | null;
        if (!card || !this.characterMesh) return;

        if (this.isInteriorMode) {
            // Indoors the button becomes the way out, and it is always live —
            // you should never be able to get stuck inside a building because
            // you cannot find the door you came in through.
            if (enterBtn) {
                enterBtn.style.display = 'block';
                enterBtn.innerText = `EXIT  ·  ${this.currentInterior?.label ?? 'BUILDING'}`;
            }
            if (btn) btn.disabled = false;
            return;   // the interior branch of update() owns the card in here
        }

        const active = this.markers.active;
        const near = this.markers.nearest(this.characterMesh.position);

        // The big floating button only appears when pressing it would work.
        if (enterBtn) {
            if (active) {
                enterBtn.style.display = 'block';
                enterBtn.innerText = active.action === 'garage'
                    ? `OPEN GARAGE  ·  ${active.label}`
                    : `ENTER  ·  ${active.label}`;
            } else {
                enterBtn.style.display = 'none';
            }
        }
        if (btn) btn.disabled = !active;

        if (active) {
            card.style.display = 'block';
            document.getElementById('bic-name')!.innerText = active.label.toUpperCase();
            document.getElementById('bic-type')!.innerText =
                active.action === 'garage' ? 'YOUR GARAGE' : 'DOOR OPEN';
            const action = document.getElementById('bic-action')!;
            action.innerText = active.action === 'garage' ? '[H] OPEN GARAGE' : '[H] ENTER';
            action.style.color = '#ffd400';
            if (hint) hint.innerText = 'Press H or click ENTER';
        } else if (near && near.dist < 260) {
            card.style.display = 'block';
            document.getElementById('bic-name')!.innerText = near.marker.label.toUpperCase();
            document.getElementById('bic-type')!.innerText = 'WALK INTO THE YELLOW MARKER';
            const action = document.getElementById('bic-action')!;
            action.innerText = `${Math.round(near.dist)}m AWAY`;
            action.style.color = '#aaaaaa';
            if (hint) hint.innerText = `${Math.round(near.dist)}m to ${near.marker.label}`;
        } else {
            card.style.display = 'none';
            if (hint) hint.innerText = 'Find a yellow marker to go inside';
        }
    }

    // Update street lamp brightness based on time of day
    private updateStreetLamps() {
        const isNight = this.timeOfDay < 6.5 || this.timeOfDay > 18.5;
        const targetIntensity = isNight ? 12 : 0;
        this.streetLampLights.forEach(l => {
            l.intensity = THREE.MathUtils.lerp(l.intensity, targetIntensity, 0.03);
        });
    }

    private updateHeadlights() {
        const isDriving = this.ridingCarId >= 0;
        const targetIntensity = isDriving ? 6 : 0;
        this.headlightL.intensity = THREE.MathUtils.lerp(this.headlightL.intensity, targetIntensity, 0.15);
        this.headlightR.intensity = THREE.MathUtils.lerp(this.headlightR.intensity, targetIntensity, 0.15);
        if (isDriving && this.characterMesh) {
            const pos = this.characterMesh.position;
            const fwd = new THREE.Vector3();
            this.camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
            const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd);
            this.headlightL.position.copy(pos).addScaledVector(right, -1.2).add(new THREE.Vector3(0, 1.8, 0));
            this.headlightR.position.copy(pos).addScaledVector(right,  1.2).add(new THREE.Vector3(0, 1.8, 0));
            this.headlightL.target.position.copy(pos).addScaledVector(fwd, 20).add(new THREE.Vector3(0, 0, 0));
            this.headlightR.target.position.copy(pos).addScaledVector(fwd, 20).add(new THREE.Vector3(0, 0, 0));
            this.headlightL.target.updateMatrixWorld();
            this.headlightR.target.updateMatrixWorld();
        }
    }

    public dispose() { this.renderer.dispose(); }
}
