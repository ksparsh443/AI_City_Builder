import * as THREE from 'three';
import { createWorld, addEntity, addComponent, removeEntity } from 'bitecs';
import { Renderer } from '../rendering/Renderer';
import { Position, Renderable, EconomyNode, DataPipeline, VisualSettings } from '../entities/Components';
import { BuildingType, BuildingConfigs, NeuralLandmarks } from '../buildings/BuildingTypes';
import { economySystem, globalResources } from '../simulation/EconomySystem';
import { missionSystem } from '../simulation/MissionSystem';
import { eventSystem } from '../simulation/EventSystem';
import { endgameSystem } from '../simulation/Endgame';
import { techEffects, unlockedBuildings } from '../simulation/ResearchTree';
import { modifiersFor } from '../simulation/Archetypes';
import { fleetEffects } from '../simulation/VehicleFleet';
import { recordFurniture } from '../simulation/Interiors';
import { upgradeCost, outputAtLevel, upkeepAtLevel, LEVEL_CURVE } from '../buildings/BuildingTypes';
import {
    autosaveTick, loadGame, saveGame, hasSave,
    type SavedBuilding, type SavedParcel, type SavedPlayer,
    type RestoreTarget, type SaveSource,
} from '../simulation/SaveSystem';
import { LandManager } from '../simulation/LandManager';
import { UIOverlay } from '../ui/UIOverlay';
import { BuildingBuilder } from '../rendering/BuildingBuilder';
import { WORLD } from '../world/WorldConfig';

export class GameEngine {
    world: any;
    renderer: Renderer;
    ui: UIOverlay;
    landManager: LandManager;
    
    lastTime: number = 0;
    selectedBuildingToPlace: BuildingType = BuildingType.Empty;
    selectedEntity: number | null = null;
    
    public selectedFurniture: string = '';
    placementMesh: THREE.Mesh;
    private blockSize = 125;
    private marketGridVisible = false;
    private plotMeshes: THREE.Mesh[] = [];

    constructor() {
        this.world = createWorld();
        this.renderer = new Renderer('game-canvas');
        (window as any).__RENDERER__ = this.renderer;
        (window as any).__GAME_ENGINE__ = this;
        this.ui = new UIOverlay(this.renderer);
        this.landManager = new LandManager();
        
        (window as any).__GAME_ENGINE__ = this;

        this.ui.onBuildingSelected = (type) => {
            this.selectedBuildingToPlace = type;
            this.updatePlacementMesh();
        };

        this.ui.onStartSimulation = async (charName, charColor, accessory, suitIndex) => {
            this.ui.logFeed("SIMULATION PROTOCOL ACTIVATED.");
            this.ui.logFeed(`ARCHITECT [${charName.toUpperCase()}] DEPLOYED.`);
            this.ui.showNotification("SYSTEM ONLINE");

            try {
                await this.renderer.initPhysics();
                this.renderer.deployCharacter(charColor, accessory, suitIndex);
                (window as any).__GAME_STARTED__ = true;

                this.playerProfile = { name: charName, color: charColor, accessory, suitIndex };
                // A stored city takes precedence over the fresh one we just
                // built — the player expects to come back to their own run.
                if (hasSave() && loadGame(this.restoreTarget)) {
                    this.ui.logFeed('PREVIOUS CITY RESTORED FROM LOCAL SAVE.');
                }
                this.ui.logFeed("PHYSICS ENGINE ONLINE. CLICK CANVAS TO LOCK CAMERA.");

                // Focus on canvas
                const canvas = document.getElementById('game-canvas');
                if (canvas) canvas.focus();
            } catch (err: any) {
                this.ui.showNotification("PHYSICS INIT FAILED — RELOAD PAGE", true);
                this.ui.logFeed(`[ERROR] ${err.message}`);
                console.error("initPhysics failed:", err);
            }
        };

        const geo = new THREE.BoxGeometry(10, 1, 10);
        geo.translate(0, 0.5, 0);
        const mat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.4, depthWrite: false });
        this.placementMesh = new THREE.Mesh(geo, mat);
        this.placementMesh.visible = false;
        this.renderer.scene.add(this.placementMesh);

        this.spawnLandmarks();
        this.spawnProceduralCity();
        this.setupPlacementInput();

        // Closing the tab must not lose the run. `pagehide` fires in cases
        // `beforeunload` does not, notably mobile Safari backgrounding.
        const persist = () => { if ((window as any).__GAME_STARTED__) saveGame(this.saveSource, true); };
        window.addEventListener('beforeunload', persist);
        window.addEventListener('pagehide', persist);
    }

    public toggleMarketGrid() {
        this.marketGridVisible = !this.marketGridVisible;
        const btn = document.getElementById('btn-grid-toggle');
        if (btn) {
            btn.innerText = `MARKET GRID: ${this.marketGridVisible ? 'ON' : 'OFF'}`;
            btn.style.background = this.marketGridVisible ? 'rgba(46, 204, 113, 0.6)' : 'rgba(46, 204, 113, 0.2)';
        }
        
        if (!this.marketGridVisible) {
            this.plotMeshes.forEach(m => this.renderer.scene.remove(m));
            this.plotMeshes = [];
        } else {
            this.refreshMarketGrid();
        }
    }

    private refreshMarketGrid() {
        this.plotMeshes.forEach(m => this.renderer.scene.remove(m));
        this.plotMeshes = [];

        // Clear existing labels
        const oldLabels = document.querySelectorAll('.parcel-label');
        oldLabels.forEach(l => l.remove());

        // Only offer parcels that are actually on dry land.
        const range = Math.floor(WORLD.CITY_HALF / this.blockSize) * this.blockSize;
        const pSize = this.blockSize;
        const playerPos = this.renderer.characterMesh?.position || new THREE.Vector3();
        
        for (let x = -range; x <= range; x += pSize) {
            for (let z = -range; z <= range; z += pSize) {
                const p = this.landManager.getParcelAt(x + pSize/2, z + pSize/2);
                if (p) {
                    const isOwned = p.owner !== null;
                    const color = isOwned ? (p.owner === 'Architect-01' ? 0x3498db : 0xe74c3c) : 0x2ecc71;
                    
                    // --- THE FLOOR OVERLAY ---
                    const geo = new THREE.PlaneGeometry(pSize - 10, pSize - 10);
                    const mat = new THREE.MeshStandardMaterial({ 
                        color, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
                        emissive: color, emissiveIntensity: 0.5
                    });
                    const mesh = new THREE.Mesh(geo, mat);
                    mesh.rotation.x = -Math.PI / 2;
                    mesh.position.set(p.x, 0.5, p.z);
                    mesh.renderOrder = 999;
                    this.renderer.scene.add(mesh);
                    this.plotMeshes.push(mesh);

                    // --- THE CYBER FENCE (Only for available plots) ---
                    if (!isOwned) {
                        const fenceGeo = BuildingBuilder.createFence(pSize - 5, pSize - 5);
                        const fenceMat = new THREE.MeshStandardMaterial({ color: 0x2ecc71, emissive: 0x2ecc71, emissiveIntensity: 1.0, transparent: true, opacity: 0.5 });
                        const fence = new THREE.Mesh(fenceGeo, fenceMat);
                        fence.position.set(p.x, 0, p.z);
                        this.renderer.scene.add(fence);
                        this.plotMeshes.push(fence);
                    }

                    // --- HTML LABELS ---
                    if (new THREE.Vector3(p.x, 0, p.z).distanceTo(playerPos) < 1000) {
                        const label = document.createElement('div');
                        label.className = 'parcel-label';
                        Object.assign(label.style, {
                            position: 'absolute', color: '#fff', background: 'rgba(0,0,0,0.8)',
                            padding: '4px 8px', borderRadius: '4px', fontSize: '10px',
                            border: `1px solid ${isOwned ? '#3498db' : '#2ecc71'}`,
                            pointerEvents: 'none', zIndex: '100', display: 'none'
                        });
                        label.innerHTML = isOwned ? `OWNER: ${p.owner}` : `FOR SALE: $${p.price.toLocaleString()}<br><small>STAND INSIDE TO BUY</small>`;
                        document.body.appendChild(label);
                        (mesh as any).htmlLabel = label;
                    }
                }
            }
        }
        this.ui.logFeed("LAND MARKET FILTER ACTIVE. GREEN FENCES = FOR SALE.");
    }

    private spawnProceduralCity() {
        // Stop at the coastline — the island only extends to WORLD.CITY_HALF,
        // and anything past it would spawn out in the bay.
        const range = Math.floor(WORLD.CITY_HALF / this.blockSize) * this.blockSize;
        // Height scale per building type — these × geometry height = world units
        // e.g. SmallModel geo = 24h, scaleY 1-4 → 24-96 world units (sensible office/tower)
        const scaleRanges: Record<number, [number, number]> = {
            [BuildingType.DataCenter]:       [1.0, 3.0],
            [BuildingType.GPUCluster]:       [1.5, 4.0],
            [BuildingType.ResearchLab]:      [1.5, 3.5],
            [BuildingType.SmallModel]:       [1.0, 4.0],
            [BuildingType.InferenceFactory]: [1.0, 2.5],
            [BuildingType.VLMVilla]:         [1.5, 4.0],
            [BuildingType.AgentHub]:         [1.5, 3.5],
        };
        const types = Object.keys(scaleRanges).map(Number);
        let baselineHousing = 0;

        for (let x = -range; x < range; x += this.blockSize) {
            for (let z = -range; z < range; z += this.blockSize) {
                if (Math.abs(x) < 200 && Math.abs(z) < 200) continue; // keep center clear
                // Most blocks get a tower; the gaps are filled by the mid-rise
                // infill layer in Renderer.buildCityInfill().
                if (Math.random() < 0.9) {
                    const type = types[Math.floor(Math.random() * types.length)] as BuildingType;
                    const [minS, maxS] = scaleRanges[type];
                    const eid = addEntity(this.world);
                    addComponent(this.world, Position, eid);
                    // Slight random offset within block so not perfectly grid-aligned
                    Position.x[eid] = x + 62.5 + (Math.random() - 0.5) * 20;
                    Position.z[eid] = z + 62.5 + (Math.random() - 0.5) * 20;
                    addComponent(this.world, Renderable, eid);
                    Renderable.type[eid] = type;
                    addComponent(this.world, VisualSettings, eid);
                    VisualSettings.scaleY[eid] = minS + Math.random() * (maxS - minS);
                    VisualSettings.color[eid] = BuildingConfigs[type].color;

                    // The city already existed before the player arrived. These
                    // towers house and employ people and draw power, but they
                    // produce no AI resources — that is the player's job. Their
                    // grid is sized 1.6x their own draw, so the run opens with
                    // real headroom instead of an immediate blackout.
                    addComponent(this.world, EconomyNode, eid);
                    const homes = 30 + Math.floor(Math.random() * 45);
                    const draw = 5 + Math.random() * 5;
                    EconomyNode.housing[eid] = homes;
                    EconomyNode.jobs[eid] = Math.floor(homes * 0.55);
                    // Residents are already counted per capita by TrafficSystem;
                    // charging their tower for the same trips double-counts them.
                    EconomyNode.traffic[eid] = 0;
                    EconomyNode.energyConsumer[eid] = draw;
                    EconomyNode.energyProducer[eid] = draw * 1.6;
                    EconomyNode.maintenanceCost[eid] = 0;
                    EconomyNode.level[eid] = 1;
                    EconomyNode.online[eid] = 1;
                    baselineHousing += homes;

                    // A door on every procedural tower, not just on the ones
                    // the player put up. Short draw range so a downtown block
                    // does not turn into a field of yellow columns.
                    this.renderer.registerBuildingEntrance(
                        type, Position.x[eid], Position.z[eid], BuildingConfigs[type].name, 90);
                }
            }
        }
        // Seed the city already partly occupied. Starting from zero would make
        // the population system look broken for the first minute while
        // migration filled empty towers.
        globalResources.population = Math.floor(baselineHousing * 0.62);
        this.ui.logFeed(`NEURAL GRID SYNCED. POPULATION ${Math.floor(globalResources.population).toLocaleString()}.`);
    }

    private spawnLandmarks() {
        NeuralLandmarks.forEach(l => {
            const eid = addEntity(this.world);
            addComponent(this.world, Position, eid);
            Position.x[eid] = Math.floor(l.pos.x / this.blockSize) * this.blockSize + 62.5;
            Position.z[eid] = Math.floor(l.pos.z / this.blockSize) * this.blockSize + 62.5;
            addComponent(this.world, Renderable, eid);
            Renderable.type[eid] = BuildingType.Landmark;
            addComponent(this.world, VisualSettings, eid);
            VisualSettings.color[eid] = l.color;
            // score 70–95 → scaleY 2.8–3.8  (landmark geo 50h → 140–190 world units)
            VisualSettings.scaleY[eid] = 2.0 + (l.score / 100) * 2.0;
        });
    }

    private setupPlacementInput() {
        const mouse = new THREE.Vector2();
        const raycaster = new THREE.Raycaster();

        window.addEventListener('mousemove', (e) => {
            mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
            mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

            if (this.selectedBuildingToPlace !== BuildingType.Empty && !this.renderer.isInteriorMode) {
                const intersect = this.renderer.getGridIntersection(mouse);
                if (intersect) {
                    intersect.x = Math.floor(intersect.x / this.blockSize) * this.blockSize + 62.5;
                    intersect.z = Math.floor(intersect.z / this.blockSize) * this.blockSize + 62.5;
                    this.placementMesh.position.copy(intersect);
                    const parcel = this.landManager.getParcelAt(intersect.x, intersect.z);
                    const mat = this.placementMesh.material as THREE.MeshBasicMaterial;
                    if (parcel && parcel.isOwnedBy('Architect-01') && parcel.canBuild()) { mat.color.setHex(0x00ff00); this.placementMesh.visible = true; }
                    else if (parcel && !parcel.owner) { mat.color.setHex(0xffaa00); this.placementMesh.visible = true; }
                    else { mat.color.setHex(0xff0000); this.placementMesh.visible = true; }
                } else { this.placementMesh.visible = false; }
            } else { this.placementMesh.visible = false; }
        });

        window.addEventListener('click', (e) => {
            const t = e.target as HTMLElement;
            if (t.closest('.hud-panel')) return;
            if (t.closest('#character-setup')) return;
            if (t.closest('#main-menu')) return;
            if (t.closest('#garage-overlay')) return;
            if (t.closest('#phone-overlay')) return;
            if (t.closest('#city-map-panel')) return;
            if (t.closest('#tutorial-panel')) return;
            // The marker ENTER button sits over the canvas; without this a
            // click on it also fired the weapon underneath. The interior guide
            // and the touch pad are over the canvas for the same reason.
            if (t.closest('#marker-enter-btn')) return;
            if (t.closest('#interior-guide')) return;
            if (t.closest('#mobile-controls')) return;

            if (this.renderer.isInteriorMode) {
                if (this.selectedFurniture) {
                    const intersect = this.renderer.getInteriorIntersection();
                    if (intersect) this.placeFurniture(this.selectedFurniture, intersect);
                }
                return;
            }

            if (this.renderer.isFPSMode) {
                const hit = this.renderer.shoot();
                if (hit) this.ui.logFeed(`<span style="color: #e74c3c;">[SYSTEM] COMBAT: NEURAL TARGET DOWN</span>`);
                return; 
            }

            if (this.selectedBuildingToPlace !== BuildingType.Empty && this.placementMesh.visible) {
                const config = BuildingConfigs[this.selectedBuildingToPlace];
                const px = this.placementMesh.position.x, pz = this.placementMesh.position.z;
                const parcel = this.landManager.getParcelAt(px, pz);
                if (parcel) {
                    if (!parcel.owner) {
                        const landCost = parcel.price;
                        if (this.landManager.purchaseParcel(parcel.id, 'Architect-01', landCost, globalResources.revenue)) {
                            globalResources.revenue -= landCost;
                            this.ui.playSFX('purchase');
                            this.ui.showNotification(`PARCEL PURCHASED: $${landCost.toLocaleString()}`);
                            if (this.marketGridVisible) this.refreshMarketGrid();
                        } else { this.ui.showNotification(`INSUFFICIENT FUNDS ($${landCost.toLocaleString()} NEEDED)`, true); }
                    } else if (parcel.isOwnedBy('Architect-01') && parcel.canBuild()) {
                        // Research and archetype both discount construction.
                        const buildCost = Math.floor(config.cost
                            * techEffects(globalResources).buildCostMult
                            * modifiersFor(globalResources).buildCostMult);
                        if (config.requiresTech && !globalResources.unlockedTech.includes(config.requiresTech)) {
                            this.ui.showNotification(
                                `LOCKED — RESEARCH ${config.requiresTech.toUpperCase()} FIRST`, true);
                        } else if (globalResources.revenue >= buildCost) {
                            globalResources.revenue -= buildCost;
                            const eid = this.spawnBuilding(this.selectedBuildingToPlace, px, pz);
                            this.playerBuiltEids.add(eid);
                            this.landManager.placeBuilding(parcel.id, eid);
                            this.ui.playSFX('build');
                            this.ui.showNotification(`ESTABLISHED: ${config.name}`);
                        } else { this.ui.showNotification(`INSUFFICIENT FUNDS`, true); }
                    }
                }
            } else {
                raycaster.setFromCamera(mouse, this.renderer.camera);
                const hit = this.selectBuildingAtMouse(raycaster);
                if (hit !== null) { this.selectedEntity = hit; this.ui.showNotification(`SELECTED: ${BuildingConfigs[Renderable.type[hit]]?.name}`); }
                else { this.selectedEntity = null; }
            }
        });
        
        window.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this.selectedBuildingToPlace = BuildingType.Empty;
            this.selectedFurniture = '';
            this.placementMesh.visible = false;
            document.querySelectorAll('.build-btn').forEach(b => (b as HTMLElement).classList.remove('active'));
        });
    }

    private placeFurniture(type: string, pos: THREE.Vector3) {
        let geo: THREE.BufferGeometry;
        switch(type) {
            case 'Sofa': geo = new THREE.BoxGeometry(6, 2, 3); break;
            case 'Bed': geo = new THREE.BoxGeometry(4, 1.5, 6); break;
            case 'Desk': geo = new THREE.BoxGeometry(4, 2, 2.5); break;
            case 'Plant': geo = new THREE.CylinderGeometry(0.5, 0.2, 4, 8); break;
            case 'Block': geo = new THREE.BoxGeometry(2, 2, 2); break;
            case 'Painting': geo = new THREE.BoxGeometry(4, 4, 0.2); break;
            default: geo = new THREE.BoxGeometry(1,1,1);
        }
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x00ffff, metalness: 0.5, roughness: 0.5 }));
        mesh.position.copy(pos);
        if (type === 'Plant') mesh.position.y += 2; else if (type === 'Block') mesh.position.y += 1; else if (['Sofa', 'Bed', 'Desk'].includes(type)) mesh.position.y += 0.75;
        this.renderer.interiorGroup.add(mesh);
        // Phase 17 — furnishing grants a small, capped city-wide bonus, so the
        // interior system connects to the economy without becoming a grind.
        this.ui.logFeed(recordFurniture(globalResources, type));
    }

    /**
     * Upgrade a building (Phase 6).
     *
     * Output climbs faster than upkeep in isolation, but upkeep climbs fast
     * enough that a city which upgrades without adding generation browns out.
     * Every stat is recomputed from the base config rather than multiplied in
     * place, so repeated upgrades cannot drift from the curve.
     */
    public upgradeEntity(eid: number) {
        const type = Renderable.type[eid] as BuildingType;
        const config = BuildingConfigs[type];
        if (!config || !EconomyNode.level[eid]) return;

        const level = EconomyNode.level[eid];
        if (level >= config.maxLevel) {
            this.ui.showNotification(`${config.name.toUpperCase()} IS AT MAX LEVEL`, true);
            return;
        }

        const cost = upgradeCost(config.cost, level);
        if (globalResources.revenue < cost) {
            this.ui.showNotification(`NEED $${cost.toLocaleString()} TO UPGRADE`, true);
            return;
        }

        globalResources.revenue -= cost;
        const next = level + 1;
        EconomyNode.level[eid] = next;
        this.applyLevelStats(eid, type, next);

        if (VisualSettings.scaleY[eid]) VisualSettings.scaleY[eid] *= LEVEL_CURVE.SCALE;
        this.ui.playSFX('upgrade');
        this.ui.showNotification(`${config.name.toUpperCase()} → LEVEL ${next}`);
        this.ui.logFeed(
            `UPGRADED ${config.name.toUpperCase()} TO L${next} — output x${outputAtLevel(next).toFixed(1)}, ` +
            `draw x${upkeepAtLevel(next).toFixed(1)}`);
    }

    /** Recompute every level-scaled stat from the base config. */
    private applyLevelStats(eid: number, type: BuildingType, level: number) {
        const c = BuildingConfigs[type];
        if (!c) return;
        const out = outputAtLevel(level);
        const up = upkeepAtLevel(level);

        EconomyNode.tokenProducer[eid] = c.tokensP * out;
        EconomyNode.computeProducer[eid] = c.compP * out;
        EconomyNode.dataProducer[eid] = c.dataP * out;
        EconomyNode.researchProducer[eid] = c.resP * out;
        EconomyNode.energyProducer[eid] = c.energyP * out;
        EconomyNode.housing[eid] = c.housing * out;
        EconomyNode.agentSlots[eid] = Math.floor(c.agentSlots * out);
        EconomyNode.roadCapacity[eid] = c.roadCapacity * out;

        EconomyNode.tokenConsumer[eid] = c.tokensC * up;
        EconomyNode.computeConsumer[eid] = c.compC * up;
        EconomyNode.dataConsumer[eid] = c.dataC * up;
        EconomyNode.energyConsumer[eid] = c.energyC * up;
        EconomyNode.maintenanceCost[eid] = c.maintenance * up;
        // Jobs and traffic scale with the building, but more gently than output.
        EconomyNode.jobs[eid] = c.jobs * Math.pow(1.35, level - 1);
        EconomyNode.traffic[eid] = c.traffic * Math.pow(1.3, level - 1);
    }

    private selectBuildingAtMouse(raycaster: THREE.Raycaster): number | null {
        let closest = Infinity, found = null;
        const ents = this.renderer.renderQuery(this.world);
        for (let i = 0; i < ents.length; i++) {
            const eid = ents[i];
            const pos = new THREE.Vector3(Position.x[eid], 0, Position.z[eid]);
            const dist = raycaster.ray.distanceToPoint(pos);
            if (dist < 15) { 
                const dToCam = pos.distanceTo(this.renderer.camera.position);
                if (dToCam < closest) { closest = dToCam; found = eid; }
            }
        }
        return found;
    }

    private updatePlacementMesh() {
        if (this.selectedBuildingToPlace === BuildingType.Empty) { this.placementMesh.visible = false; return; }
        (this.placementMesh.material as THREE.MeshBasicMaterial).color.setHex(BuildingConfigs[this.selectedBuildingToPlace].color || 0x00ffff);
    }

    /**
     * Create a building entity.
     *
     * `instant` skips the construction timer — used for the procedural city and
     * the landmarks, which are meant to be standing when the player arrives.
     */
    private spawnBuilding(type: BuildingType, x: number, z: number, instant = false) {
        const eid = addEntity(this.world);
        addComponent(this.world, Position, eid);
        Position.x[eid] = x; Position.y[eid] = 0; Position.z[eid] = z;
        addComponent(this.world, Renderable, eid);
        Renderable.type[eid] = type;

        addComponent(this.world, VisualSettings, eid);
        const config = BuildingConfigs[type];
        VisualSettings.color[eid] = config?.color || 0x00ffff;
        // Per-type natural height scale (× geometry height = world units)
        const heightScales: Partial<Record<BuildingType, number>> = {
            [BuildingType.DataCenter]:       1.5,   // flat warehouse
            [BuildingType.GPUCluster]:       2.0,   // medium cube
            [BuildingType.ResearchLab]:      2.5,   // capsule mid-rise
            [BuildingType.SmallModel]:       2.0,   // modest office
            [BuildingType.MediumModel]:      2.5,
            [BuildingType.LLMTower]:         3.5,   // tall skyscraper
            [BuildingType.VLMVilla]:         2.0,
            [BuildingType.InferenceFactory]: 2.0,
            [BuildingType.AgentHub]:         2.5,
            [BuildingType.SingularityNexus]: 4.5,   // massive landmark
            [BuildingType.GunStore]:         1.5,
            [BuildingType.Landmark]:         3.0,
            // Phase 3/5/12/19 — these geometries are already at world scale,
            // so they need far less vertical stretch than the originals.
            [BuildingType.PowerPlant]:       1.0,
            [BuildingType.SolarFarm]:        1.0,
            [BuildingType.FusionPlant]:      1.0,
            [BuildingType.Housing]:          1.0,
            [BuildingType.Arcology]:         1.0,
            [BuildingType.TransitHub]:       1.0,
            [BuildingType.AGICore]:          1.0,
        };
        VisualSettings.scaleY[eid] = heightScales[type] ?? 2.0;

        if (config) {
            addComponent(this.world, EconomyNode, eid);
            // Properly initialize all economy node values from config
            EconomyNode.tokenProducer[eid] = config.tokensP;
            EconomyNode.tokenConsumer[eid] = config.tokensC;
            EconomyNode.computeProducer[eid] = config.compP;
            EconomyNode.computeConsumer[eid] = config.compC;
            EconomyNode.dataProducer[eid] = config.dataP;
            EconomyNode.dataConsumer[eid] = config.dataC;
            EconomyNode.researchProducer[eid] = config.resP;
            EconomyNode.maintenanceCost[eid] = config.maintenance;
            EconomyNode.level[eid] = 1;
            EconomyNode.isGlitching[eid] = 0;
            EconomyNode.hallucinationLevel[eid] = 0;
            EconomyNode.age[eid] = 0;

            // Phase 3/4/5/12 — the rest of the input-output table.
            EconomyNode.energyConsumer[eid] = config.energyC;
            EconomyNode.energyProducer[eid] = config.energyP;
            EconomyNode.jobs[eid] = config.jobs;
            EconomyNode.housing[eid] = config.housing;
            EconomyNode.traffic[eid] = config.traffic;
            EconomyNode.roadCapacity[eid] = config.roadCapacity;
            EconomyNode.agentSlots[eid] = config.agentSlots;
            EconomyNode.isRenewable[eid] = config.renewable ? 1 : 0;
            // `efficiency` doubles as the solar flag: 1 means the generation
            // follows the sun and stops at night. See EconomySystem.aggregate.
            EconomyNode.efficiency[eid] = type === BuildingType.SolarFarm ? 1 : 0;

            // Construction time scales with cost, so a Core Tower is a
            // commitment rather than an instant purchase.
            EconomyNode.online[eid] = instant ? 1 : 0;
            EconomyNode.buildTimer[eid] = instant
                ? 0
                : Math.min(25, 2 + config.cost / 900) * fleetEffects(globalResources).buildTimeMult;
            EconomyNode.staffing[eid] = 1;
        }

        // Every structure you put up is a place you can walk into.
        this.renderer.registerBuildingEntrance(type, x, z, config?.name ?? 'FACILITY');
        return eid;
    }

    // ── Persistence (Phase 22) ───────────────────────────────────────
    // The engine owns the world, so it is the only thing that can collect and
    // restore it. SaveSystem handles the storage, versioning and failure modes.

    /** Set once the player deploys, so a save records who they were playing. */
    private playerProfile: SavedPlayer = { name: 'Architect-01', color: 0x00ffff, accessory: 0, suitIndex: 0 };

    /** Entities the player built, which are the only ones worth saving. */
    private playerBuiltEids = new Set<number>();

    public readonly saveSource: SaveSource = {
        collectBuildings: () => {
            const out: SavedBuilding[] = [];
            for (const eid of this.playerBuiltEids) {
                out.push({
                    type: Renderable.type[eid],
                    x: Position.x[eid],
                    z: Position.z[eid],
                    scaleY: VisualSettings.scaleY[eid],
                    level: EconomyNode.level[eid],
                    age: EconomyNode.age[eid],
                    online: EconomyNode.online[eid],
                    playerBuilt: true,
                });
            }
            return out;
        },
        collectParcels: () => {
            const out: SavedParcel[] = [];
            for (const p of this.landManager.getOwnedParcels(this.playerProfile.name)) {
                out.push({ id: p.id, owner: p.owner, hasBuilding: p.buildingEid !== null });
            }
            return out;
        },
        collectPlayer: () => this.playerProfile,
    };

    public readonly restoreTarget: RestoreTarget = {
        clearBuildings: () => {
            for (const eid of this.playerBuiltEids) removeEntity(this.world, eid);
            this.playerBuiltEids.clear();
        },
        restoreBuilding: (b: SavedBuilding) => {
            // Restored buildings come back finished — they were finished when
            // the player closed the tab.
            const eid = this.spawnBuilding(b.type as BuildingType, b.x, b.z, true);
            EconomyNode.level[eid] = Math.max(1, b.level);
            EconomyNode.age[eid] = b.age;
            VisualSettings.scaleY[eid] = b.scaleY;
            this.applyLevelStats(eid, b.type as BuildingType, EconomyNode.level[eid]);
            this.playerBuiltEids.add(eid);
        },
        restoreParcels: (parcels: SavedParcel[]) => {
            for (const p of parcels) {
                if (p.owner) this.landManager.forceOwn(p.id, p.owner);
            }
        },
        restorePlayer: (p: SavedPlayer) => { this.playerProfile = p; },
    };

    public saveNow() { saveGame(this.saveSource); }
    public loadNow(): boolean { return loadGame(this.restoreTarget); }
    public hasSavedCity(): boolean { return hasSave(); }

    public start() { this.lastTime = performance.now(); this.loop(this.lastTime); }
    public destroy() { this.renderer.dispose(); this.selectedEntity = null; }

    private loop = (time: number) => {
        requestAnimationFrame(this.loop);
        const dt = (time - this.lastTime) / 1000;
        this.lastTime = time;
        try {
            // Order matters: the economy resolves the city's numbers, then the
            // systems that read them decide what happened this tick.
            economySystem(this.world, dt);
            eventSystem(globalResources, dt);
            missionSystem(globalResources);
            endgameSystem(globalResources);
            autosaveTick(this.saveSource, dt);

            if (this.ui.advisor) this.ui.advisor.update(time / 1000);
            this.updateCitizenInteractions(dt);
            this.updateMarketLabels();
            this.ui.update(this.renderer, this.selectedEntity);
            this.renderer.update(this.world);
        } catch (err: any) {
            const log = document.getElementById('debug-log');
            if (log && !log.querySelector('.loop-err')) {
                const div = document.createElement('div');
                div.className = 'loop-err';
                div.style.cssText = 'padding:10px;border:1px solid #f00;background:rgba(255,0,0,0.15);color:#fff;word-break:break-all;white-space:pre-wrap;';
                div.innerText = `[LOOP ERROR] ${err.message}\n${err.stack || ''}`;
                log.style.display = 'block';
                log.appendChild(div);
            }
            console.error('[LOOP ERROR]', err);
        }
    };

    private updateMarketLabels() {
        if (!this.marketGridVisible) return;
        this.plotMeshes.forEach(mesh => {
            const label = (mesh as any).htmlLabel;
            if (label) {
                const vector = mesh.position.clone().project(this.renderer.camera);
                const x = (vector.x * 0.5 + 0.5) * window.innerWidth;
                const y = (vector.y * -0.5 + 0.5) * window.innerHeight;
                
                if (vector.z < 1.0) {
                    label.style.display = 'block';
                    label.style.left = `${x}px`;
                    label.style.top = `${y}px`;
                } else {
                    label.style.display = 'none';
                }
            }
        });
    }

    private nextDialogueTime: number = 0;
    private updateCitizenInteractions(dt: number) {
        if (!this.renderer.characterMesh || !this.renderer.isFPSMode) return;
        this.nextDialogueTime -= dt;
        if (this.nextDialogueTime > 0) return;
        const charPos = this.renderer.characterMesh.position;
        for (let i = 0; i < this.renderer.citizenData.length; i++) {
            const c = this.renderer.citizenData[i];
            if (charPos.distanceTo(c.pos) < 15) { 
                const q = ["Booming towers!", "Need data!", "Singularity!", "Nice fit!", "Watch it!"];
                this.ui.logFeed(`<span style="color: #badc58;">[CITIZEN]</span> "${q[Math.floor(Math.random()*q.length)]}"`);
                this.nextDialogueTime = 10; break;
            }
        }
    }
}
