import * as THREE from 'three';
import { createWorld, addEntity, addComponent } from 'bitecs';
import { Renderer } from '../rendering/Renderer';
import { Position, Renderable, EconomyNode, DataPipeline, VisualSettings } from '../entities/Components';
import { BuildingType, BuildingConfigs, NeuralLandmarks } from '../buildings/BuildingTypes';
import { economySystem, globalResources } from '../simulation/EconomySystem';
import { LandManager } from '../simulation/LandManager';
import { UIOverlay } from '../ui/UIOverlay';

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

        this.ui.onStartSimulation = async (charName, charColor, accessory) => {
            this.ui.logFeed("SIMULATION PROTOCOL ACTIVATED.");
            this.ui.logFeed(`ARCHITECT [${charName.toUpperCase()}] DEPLOYED.`);
            this.ui.showNotification("SYSTEM ONLINE");
            
            await this.renderer.initPhysics();
            this.renderer.deployCharacter(charColor, accessory);
            
            // Focus on canvas
            const canvas = document.getElementById('game-canvas');
            if (canvas) canvas.focus();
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

        const range = 2500;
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
                        label.innerHTML = isOwned ? `OWNER: ${p.owner}` : `FOR SALE: $5,000<br><small>STAND INSIDE TO BUY</small>`;
                        document.body.appendChild(label);
                        (mesh as any).htmlLabel = label;
                    }
                }
            }
        }
        this.ui.logFeed("LAND MARKET FILTER ACTIVE. GREEN FENCES = FOR SALE.");
    }

    private spawnProceduralCity() {
        const range = 5000;
        for(let x = -range; x < range; x += this.blockSize) {
            for(let z = -range; z < range; z += this.blockSize) {
                if (Math.abs(x) < 150 && Math.abs(z) < 150) continue;
                if (Math.random() < 0.6) {
                    const types = [BuildingType.DataCenter, BuildingType.GPUCluster, BuildingType.ResearchLab, BuildingType.SmallModel, BuildingType.InferenceFactory, BuildingType.VLMVilla, BuildingType.AgentHub];
                    const type = types[Math.floor(Math.random() * types.length)];
                    const offsetX = (Math.random() - 0.5) * 40;
                    const offsetZ = (Math.random() - 0.5) * 40;
                    const eid = addEntity(this.world);
                    addComponent(this.world, Position, eid);
                    Position.x[eid] = x + 62.5 + offsetX;
                    Position.z[eid] = z + 62.5 + offsetZ;
                    addComponent(this.world, Renderable, eid);
                    Renderable.type[eid] = type;
                    addComponent(this.world, VisualSettings, eid);
                    VisualSettings.scaleY[eid] = 0.5 + Math.random() * 2.5;
                    VisualSettings.color[eid] = BuildingConfigs[type].color;
                }
            }
        }
        this.ui.logFeed("NEURAL GRID SYNCED.");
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
            VisualSettings.scaleY[eid] = l.score / 40;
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
            if ((e.target as HTMLElement).closest('.hud-panel')) return;
            if ((e.target as HTMLElement).closest('#character-setup')) return;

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
                        const landCost = 5000;
                        if (this.landManager.purchaseParcel(parcel.id, 'Architect-01', landCost, globalResources.revenue)) {
                            globalResources.revenue -= landCost;
                            this.ui.showNotification(`PARCEL ${parcel.id} PURCHASED`);
                        } else { this.ui.showNotification(`INSUFFICIENT FUNDS`, true); }
                    } else if (parcel.isOwnedBy('Architect-01') && parcel.canBuild()) {
                        if (globalResources.revenue >= config.cost) {
                            globalResources.revenue -= config.cost;
                            const eid = this.spawnBuilding(this.selectedBuildingToPlace, px, pz);
                            this.landManager.placeBuilding(parcel.id, eid);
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
        this.ui.logFeed(`PLACED ${type.toUpperCase()} IN PENTHOUSE.`);
    }

    public upgradeEntity(eid: number) {
        if (!EconomyNode.level[eid]) return;
        const config = BuildingConfigs[Renderable.type[eid]];
        const cost = Math.floor(config.cost * 0.8);
        if (globalResources.revenue >= cost) {
            globalResources.revenue -= cost;
            EconomyNode.level[eid]++;
            EconomyNode.tokenProducer[eid] *= 1.5;
            if(VisualSettings.scaleY[eid]) VisualSettings.scaleY[eid] *= 1.2;
            this.ui.showNotification(`${config.name} UPGRADED TO LVL ${EconomyNode.level[eid]}`);
        } else { this.ui.showNotification("INSUFFICIENT FUNDS", true); }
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

    private spawnBuilding(type: BuildingType, x: number, z: number) {
        const eid = addEntity(this.world);
        addComponent(this.world, Position, eid);
        Position.x[eid] = x; Position.y[eid] = 0; Position.z[eid] = z;
        addComponent(this.world, Renderable, eid);
        Renderable.type[eid] = type;
        const config = BuildingConfigs[type];
        if (config) { addComponent(this.world, EconomyNode, eid); EconomyNode.tokenProducer[eid] = config.tokensP; EconomyNode.level[eid] = 1; }
        return eid;
    }

    public start() { this.lastTime = performance.now(); this.loop(this.lastTime); }
    public destroy() { this.renderer.dispose(); this.selectedEntity = null; }

    private loop = (time: number) => {
        requestAnimationFrame(this.loop);
        const dt = (time - this.lastTime) / 1000;
        this.lastTime = time;
        economySystem(this.world, dt);
        if (this.ui.advisor) this.ui.advisor.update(time / 1000);
        this.updateCitizenInteractions(dt);
        this.updateMarketLabels();
        this.ui.update(this.renderer, this.selectedEntity);
        this.renderer.update(this.world);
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
