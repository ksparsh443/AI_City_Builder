import { globalResources } from '../simulation/EconomySystem';
import { BuildingType, BuildingConfigs } from '../buildings/BuildingTypes';
import { EconomyNode, Renderable } from '../entities/Components';
import { LLMAdvisor } from '../simulation/LLMAdvisor';

export class UIOverlay {
    private domElements: Record<string, HTMLElement | null> = {};
    private liveFeed: HTMLElement | null;
    private notificationBox: HTMLElement | null;
    public advisor: LLMAdvisor;
    public onBuildingSelected?: (type: BuildingType) => void;
    public onStartSimulation?: (charName: string, charColor: number, accessory: number) => void;
    public audioEnabled: boolean = false;
    public musicEnabled: boolean = false;
    private audioCtx: AudioContext | null = null;
    private musicNodes: any[] = [];

    private missions = [
        { id: 0, desc: "PURCHASE LAND (CLICK ANY EMPTY PLOT)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels('Architect-01').length > 0 },
        { id: 1, desc: "ESTABLISH NODE (SELECT BUILDING & CLICK PLOT)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels('Architect-01').some((p: any) => p.buildingEid !== null) },
        { id: 2, desc: "COLLECT REVENUE (WAIT FOR $1,200)", check: () => globalResources.revenue > 1200 },
        { id: 3, desc: "ENTER PENTHOUSE (WALK TO TOWER & PRESS [E])", check: () => (window as any).__RENDERER__?.isInteriorMode },
        { id: 4, desc: "EXPLORE THE GRID (TAKE A FLIGHT OR DRIVE)", check: () => false }
    ];
    private currentMissionIdx = 0;
    private playerName = 'Architect-01';

    constructor(renderer?: any) {
        this.domElements = {
            combinedRes: document.getElementById('res-combined'),
            revenue: document.getElementById('res-revenue'),
            clock: document.getElementById('clock-time'),
            weather: document.getElementById('weather-status'),
            hpBar: document.getElementById('hp-bar-fill'),
            hpText: document.getElementById('hp-text'),
            mission: document.getElementById('mission-desc'),
            enterBuildingBtn: document.getElementById('btn-enter-building')
        };
        this.liveFeed = document.getElementById('live-feed');
        this.notificationBox = document.getElementById('notification-box');
        
        // Initialize missions with dynamic player name
        this.missions = [
            { id: 0, desc: "PURCHASE LAND (CLICK ANY EMPTY PLOT)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels(this.playerName).length > 0 },
            { id: 1, desc: "ESTABLISH NODE (SELECT BUILDING & CLICK PLOT)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels(this.playerName).some((p: any) => p.buildingEid !== null) },
            { id: 2, desc: "COLLECT REVENUE (WAIT FOR $1,200)", check: () => globalResources.revenue > 1200 },
            { id: 3, desc: "ENTER PENTHOUSE (WALK TO TOWER & PRESS [E])", check: () => (window as any).__RENDERER__?.isInteriorMode },
            { id: 4, desc: "EXPLORE THE GRID (TAKE A FLIGHT OR DRIVE)", check: () => false }
        ];

        this.setupBuildMenu();
        this.setupCharacterCreation();
        (window as any).__GAME_UI__ = this;
        this.advisor = new LLMAdvisor();
    }

    public toggleAudio() {
        this.audioEnabled = !this.audioEnabled;
        const btn = document.getElementById('btn-audio');
        if (btn) { btn.innerText = `AUDIO: ${this.audioEnabled ? 'ON' : 'OFF'}`; btn.style.background = this.audioEnabled ? '#27ae60' : '#e67e22'; }
        if (this.audioEnabled) { this.showNotification("Voice Engine Online"); } else { window.speechSynthesis.cancel(); }
    }

    public stopTalking() { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }

    public toggleMusic() {
        this.musicEnabled = !this.musicEnabled;
        const btn = document.getElementById('btn-music');
        if (btn) { btn.innerText = `MUSIC: ${this.musicEnabled ? 'ON' : 'OFF'}`; btn.style.background = this.musicEnabled ? '#27ae60' : '#8e44ad'; }
        if (this.musicEnabled) {
            if (!this.audioCtx) this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
            this.audioCtx.resume();
            this.startCinematicMusic();
        } else {
            this.musicNodes.forEach(n => { try { n.stop(); } catch(e) {} });
            this.musicNodes = [];
        }
    }

    private startCinematicMusic() {
        if (!this.audioCtx) return;
        const playPerc = () => {
            if(!this.musicEnabled || !this.audioCtx) return;
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(60 + Math.random()*10, this.audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.1);
            osc.connect(gain); gain.connect(this.audioCtx.destination);
            osc.start(); osc.stop(this.audioCtx.currentTime + 0.1);
            this.musicNodes.push(osc);
            setTimeout(playPerc, 1000 + Math.random()*2000);
        };
        playPerc();
        const pad = this.audioCtx.createOscillator();
        const padGain = this.audioCtx.createGain();
        pad.type = 'sine'; pad.frequency.value = 110; 
        padGain.gain.value = 0.05; pad.connect(padGain); padGain.connect(this.audioCtx.destination);
        pad.start(); this.musicNodes.push(pad);
    }

    public setWeapon(name: string) {
        const wEl = document.getElementById('current-weapon');
        if (wEl) wEl.innerText = name;
    }

    private setupCharacterCreation() {
        const modal = document.getElementById('character-setup');
        const deployBtn = document.getElementById('btn-deploy');
        const colorBtns = document.querySelectorAll('.color-btn');
        let selectedColor = 0x3498db;
        colorBtns.forEach(btn => btn.addEventListener('click', (e) => {
            colorBtns.forEach(b => b.classList.remove('selected'));
            const target = e.currentTarget as HTMLElement; target.classList.add('selected');
            selectedColor = parseInt(target.getAttribute('data-color') || '0x3498db', 16);
        }));
        if (deployBtn) deployBtn.addEventListener('click', () => {
            const nameInput = document.getElementById('char-name') as HTMLInputElement;
            this.playerName = nameInput.value || 'Architect-01';
            const accessorySelect = document.getElementById('char-accessory') as HTMLSelectElement;
            const accessoryVal = accessorySelect ? parseInt(accessorySelect.value, 10) : 0;
            if (modal) { modal.style.opacity = '0'; setTimeout(() => modal.style.display = 'none', 500); }
            if (this.onStartSimulation) this.onStartSimulation(this.playerName, selectedColor, accessoryVal);
        });
    }

    private setupBuildMenu() {
        const buttons = document.querySelectorAll('.build-btn[data-type]');
        buttons.forEach(btn => btn.addEventListener('click', (e) => {
            const target = e.currentTarget as HTMLElement; const typeName = target.getAttribute('data-type');
            const typeEnum = (BuildingType as any)[typeName!] as BuildingType;
            if (typeEnum !== undefined) {
                if (typeEnum === BuildingType.LLMTower && globalResources.research < 1000) { this.showNotification("LOCKED: NEED 1,000 RESEARCH", true); return; }
                if (this.onBuildingSelected) this.onBuildingSelected(typeEnum);
                buttons.forEach(b => (b as HTMLElement).classList.remove('active')); target.classList.add('active');
                this.logFeed(`READY TO ESTABLISH: ${typeName?.toUpperCase()}`);
            }
        }));

        const furnBtns = document.querySelectorAll('.furn-btn');
        furnBtns.forEach(btn => btn.addEventListener('click', (e) => {
            const target = e.currentTarget as HTMLElement; 
            const furnName = target.getAttribute('data-furn');
            if (furnName) {
                (window as any).__GAME_ENGINE__.selectedFurniture = furnName;
                furnBtns.forEach(b => b.classList.remove('active')); 
                target.classList.add('active');
                this.logFeed(`READY TO PLACE: ${furnName.toUpperCase()}`);
            }
        }));
    }

    public update(renderer: any, selectedEid: number | null) {
        // --- MISSION LOGIC ---
        if (this.currentMissionIdx < this.missions.length - 1) {
            if (this.missions[this.currentMissionIdx].check()) {
                this.currentMissionIdx++;
                this.showNotification("OBJECTIVE COMPLETE");
                this.logFeed(`<span style="color: #f1c40f;">NEW MISSION:</span> ${this.missions[this.currentMissionIdx].desc}`);
            }
        }
        if (this.domElements.mission) this.domElements.mission.innerText = this.missions[this.currentMissionIdx].desc;

        // --- STATS UPDATE ---
        const formatNum = (num: number) => Math.floor(num).toLocaleString();
        if (this.domElements.combinedRes) {
            this.domElements.combinedRes.innerText = `${formatNum(globalResources.data)} / ${formatNum(globalResources.compute)}`;
        }
        
        if (this.domElements.revenue) {
            const rate = globalResources.revenueRate >= 0 ? '+' : '';
            this.domElements.revenue.innerText = `$${formatNum(globalResources.revenue)} (${rate}${Math.floor(globalResources.revenueRate)}/s)`;
        }

        if (this.domElements.hpBar && this.domElements.hpText) {
            const hp = Math.max(0, Math.floor(renderer.playerHealth));
            this.domElements.hpBar.style.width = `${hp}%`;
            this.domElements.hpBar.style.background = hp < 30 ? '#e74c3c' : (hp < 60 ? '#f39c12' : '#2ecc71');
            this.domElements.hpText.innerText = `${hp}%`;
        }

        const bottomBar = document.getElementById('bottom-bar');
        const interiorBar = document.getElementById('interior-bar');
        const enterBuildingBtn = this.domElements.enterBuildingBtn;
        
        if (renderer.isInteriorMode) {
            if (bottomBar) bottomBar.style.display = 'none';
            if (interiorBar) interiorBar.style.display = 'flex';
            if (enterBuildingBtn) {
                enterBuildingBtn.innerText = "EXIT BUILDING";
                enterBuildingBtn.style.opacity = '1';
                enterBuildingBtn.style.pointerEvents = 'auto';
            }
        } else {
            if (bottomBar) bottomBar.style.display = 'flex';
            if (interiorBar) interiorBar.style.display = 'none';
            
            const promptEl = document.getElementById('interaction-prompt');
            if (enterBuildingBtn) {
                if (promptEl && promptEl.style.display === 'block' && promptEl.innerText.includes("ENTER")) {
                    enterBuildingBtn.innerText = "ENTER BUILDING";
                    enterBuildingBtn.style.opacity = '1';
                    enterBuildingBtn.style.pointerEvents = 'auto';
                } else {
                    enterBuildingBtn.style.opacity = '0.3';
                    enterBuildingBtn.style.pointerEvents = 'none';
                }
            }
        }

        const infoEl = document.getElementById('node-stats');
        if (infoEl) {
            if (selectedEid !== null) {
                const type = Renderable.type[selectedEid] as BuildingType; const config = BuildingConfigs[type];
                if (config) {
                    infoEl.innerHTML = `
                        <div style="color: #3498db; font-weight: bold; margin-bottom: 5px;">${config.name.toUpperCase()}</div>
                        Production: <span style="color: #2ecc71;">${formatNum(EconomyNode.tokenProducer[selectedEid])} T/s</span><br>
                        Level: <span style="color: #f1c40f;">${EconomyNode.level[selectedEid]}</span>
                        <button class="build-btn" style="width: 100%; margin-top: 10px; font-size: 10px;" onclick="window.__GAME_ENGINE__.upgradeEntity(${selectedEid})">UPGRADE</button>
                    `;
                }
            } else {
                const mode = renderer.isFPSMode ? (renderer.ridingCarId >= 0 ? "DRIVING" : (renderer.ridingBikeId >= 0 ? "BIKE" : (renderer.jetpackActive ? "JETPACK" : "WALKING"))) : "OVERVIEW";
                infoEl.innerHTML = `
                    <b>CURRENT MODE</b><br>
                    Status: <span style="color: #00ffff;">${mode}</span><br>
                    Time: <span style="color: #f1c40f;">${Math.floor(renderer.timeOfDay)}:00</span>
                    <div style="margin-top: 5px; font-size: 10px; opacity: 0.7;">[L] Toggle Light/Dark Cycle</div>
                `;
            }
        }
        if (this.domElements.clock && renderer) {
            const h = Math.floor(renderer.timeOfDay || 0); const m = Math.floor(((renderer.timeOfDay || 0) - h) * 60);
            this.domElements.clock.innerText = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
        }
        if (this.domElements.weather && renderer) {
            this.domElements.weather.innerText = renderer.isRaining ? "RAIN" : "CLEAR";
            this.domElements.weather.style.color = renderer.isRaining ? "#3498db" : "#2ecc71";
        }
    }

    public logFeed(msg: string) {
        if (!this.liveFeed) return;
        const entry = document.createElement('div'); entry.innerHTML = `[${new Date().toLocaleTimeString([], {hour12: false, hour: '2-digit', minute:'2-digit', second:'2-digit'})}] ${msg}`;
        this.liveFeed.prepend(entry); if (this.liveFeed.children.length > 10) this.liveFeed.removeChild(this.liveFeed.lastChild!);
    }

    public showNotification(msg: string, isError: boolean = false) {
        if (!this.notificationBox) return;
        const notif = document.createElement('div'); notif.className = 'notif'; if (isError) notif.style.background = '#C0392B';
        notif.innerText = `>> ${msg.toUpperCase()}`; this.notificationBox.appendChild(notif);
        setTimeout(() => { notif.style.opacity = '0'; notif.style.transition = 'opacity 0.5s'; setTimeout(() => notif.remove(), 500); }, 3000);
    }
}
