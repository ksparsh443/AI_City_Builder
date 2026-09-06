import { globalResources } from '../simulation/EconomySystem';
import { BuildingType, BuildingConfigs } from '../buildings/BuildingTypes';
import { EconomyNode, Renderable } from '../entities/Components';
import { LLMAdvisor } from '../simulation/LLMAdvisor';
import { PhoneUI } from './PhoneUI';
import { HudMain } from './HudMain';
import { unlockedBuildings } from '../simulation/ResearchTree';
import { gridStatus } from '../simulation/EnergySystem';
import { trafficStatus } from '../simulation/TrafficSystem';
import { BuildingConfigs as Configs } from '../buildings/BuildingTypes';
import { archetypeSpec } from '../simulation/Archetypes';
import type { Archetype } from '../simulation/state/CityState';

export class UIOverlay {
    private domElements: Record<string, HTMLElement | null> = {};
    private liveFeed: HTMLElement | null;
    private notificationBox: HTMLElement | null;
    public advisor: LLMAdvisor;
    public hud!: HudMain;
    public onBuildingSelected?: (type: BuildingType) => void;
    public onStartSimulation?: (charName: string, charColor: number, accessory: number, suitIndex: number) => void;
    public audioEnabled: boolean = false;
    public musicEnabled: boolean = false;
    private audioCtx: AudioContext | null = null;
    private musicNodes: any[] = [];

    private missions = [
        { id: 0, desc: "PURCHASE LAND (WALK NEAR PLOT, PRESS [E] OR CLICK)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels('Architect-01').length > 0 },
        { id: 1, desc: "ESTABLISH NODE (SELECT BUILDING TYPE BELOW, CLICK PLOT)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels('Architect-01').some((p: any) => p.buildingEid !== null) },
        { id: 2, desc: "GROW WEALTH TO $50,000 (BUILD MORE NODES)", check: () => globalResources.revenue >= 50000 },
        { id: 3, desc: "ENTER A BUILDING (STAND IN A YELLOW MARKER, PRESS [H])", check: () => (window as any).__RENDERER__?.isInteriorMode },
        { id: 4, desc: "EXPLORE THE NEURAL GRID (PRESS [J] JETPACK, [F] VEHICLE)", check: () => (window as any).__RENDERER__?.jetpackActive || (window as any).__RENDERER__?.ridingCarId >= 0 }
    ];
    private currentMissionIdx = 0;
    private playerName = 'Architect-01';
    private tutorialStep = 0;
    private phone: PhoneUI | null = null;

    private readonly tutorialSteps = [
        { title: "WELCOME", text: "You're the Architect of an AI city. Goal: build money-making AI models, earn cash, then grow into mega-towers. Let's set up your first node." },
        { title: "STEP 1 — MOVE", text: "WASD = walk  ·  Mouse / right-click drag = look  ·  Space = jump  ·  V = change camera. Click the screen to capture the mouse." },
        { title: "STEP 2 — BUY LAND", text: "Turn on MARKET GRID (bottom-left). Green plots are for sale. Walk onto one and press E (or click) to buy it." },
        { title: "STEP 3 — BUILD INCOME", text: "Pick EDGE AI OFFICE from the bottom bar (cheap, makes money) and click your plot. It earns cash every second — watch City Funds rise." },
        { title: "STEP 4 — GROW", text: "Add a DATA CENTER + GPU GRID to feed bigger models, then unlock the CORE TOWER. Press C anytime for the full controls list." },
        { title: "STEP 5 — EXPLORE", text: "Yellow markers are doors — stand in one and press H (or click ENTER). Your house and garage are marked. F = car  ·  J = jetpack  ·  M = city map  ·  P = phone  ·  1-5 = weapons." }
    ];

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
            { id: 0, desc: "PURCHASE LAND (WALK NEAR PLOT, PRESS [E] OR CLICK)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels(this.playerName).length > 0 },
            { id: 1, desc: "ESTABLISH NODE (SELECT BUILDING TYPE BELOW, CLICK PLOT)", check: () => (window as any).__GAME_ENGINE__?.landManager.getOwnedParcels(this.playerName).some((p: any) => p.buildingEid !== null) },
            { id: 2, desc: "GROW WEALTH TO $50,000 (BUILD MORE NODES)", check: () => globalResources.revenue >= 50000 },
            { id: 3, desc: "ENTER A BUILDING (STAND IN A YELLOW MARKER, PRESS [H])", check: () => (window as any).__RENDERER__?.isInteriorMode },
            { id: 4, desc: "EXPLORE THE NEURAL GRID (PRESS [J] JETPACK, [F] VEHICLE)", check: () => (window as any).__RENDERER__?.jetpackActive || (window as any).__RENDERER__?.ridingCarId >= 0 }
        ];

        this.setupBuildMenu();
        this.setupCharacterCreation();
        this.phone = new PhoneUI();
        (window as any).__GAME_UI__ = this;
        (window as any).__PHONE__ = this.phone;
        // The main HUD owns the panels, so it has to exist before anything
        // tries to open one.
        this.hud = new HudMain();
        this.advisor = new LLMAdvisor();
    }

    public toggleAudio() {
        this.audioEnabled = !this.audioEnabled;
        const btn = document.getElementById('btn-audio');
        if (btn) { btn.innerText = `AUDIO: ${this.audioEnabled ? 'ON' : 'OFF'}`; btn.style.background = this.audioEnabled ? '#27ae60' : '#e67e22'; }
        if (this.audioEnabled) { this.showNotification("Voice Engine Online"); } else { window.speechSynthesis.cancel(); }
    }

    public stopTalking() { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }

    // ===== SOUND EFFECTS SYSTEM =====
    private getAudioCtx(): AudioContext | null {
        if (!this.audioCtx) {
            try { this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch(e) { return null; }
        }
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        return this.audioCtx;
    }

    public playSFX(type: 'purchase' | 'build' | 'error' | 'success' | 'shot' | 'explosion' | 'surge' | 'upgrade') {
        const ctx = this.getAudioCtx();
        if (!ctx) return;
        const now = ctx.currentTime;
        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.25;
        masterGain.connect(ctx.destination);

        switch (type) {
            case 'purchase': {
                // Rising two-note chime
                [523, 784].forEach((freq, i) => {
                    const o = ctx.createOscillator(); const g = ctx.createGain();
                    o.type = 'sine'; o.frequency.value = freq;
                    g.gain.setValueAtTime(0, now + i*0.12); g.gain.linearRampToValueAtTime(0.4, now + i*0.12 + 0.02);
                    g.gain.exponentialRampToValueAtTime(0.001, now + i*0.12 + 0.3);
                    o.connect(g); g.connect(masterGain); o.start(now + i*0.12); o.stop(now + i*0.12 + 0.35);
                });
                break;
            }
            case 'build': {
                // Sci-fi construction blip
                const o = ctx.createOscillator(); const g = ctx.createGain();
                o.type = 'sawtooth';
                o.frequency.setValueAtTime(200, now); o.frequency.exponentialRampToValueAtTime(800, now + 0.15);
                g.gain.setValueAtTime(0.3, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
                o.connect(g); g.connect(masterGain); o.start(now); o.stop(now + 0.3);
                break;
            }
            case 'error': {
                // Low buzzing error
                const o = ctx.createOscillator(); const g = ctx.createGain();
                o.type = 'square'; o.frequency.value = 80;
                g.gain.setValueAtTime(0.2, now); g.gain.setValueAtTime(0.2, now + 0.1);
                g.gain.linearRampToValueAtTime(0, now + 0.3);
                o.connect(g); g.connect(masterGain); o.start(now); o.stop(now + 0.35);
                break;
            }
            case 'success': {
                // Ascending three-note fanfare
                [523, 659, 784, 1047].forEach((freq, i) => {
                    const o = ctx.createOscillator(); const g = ctx.createGain();
                    o.type = 'triangle'; o.frequency.value = freq;
                    g.gain.setValueAtTime(0, now + i*0.1); g.gain.linearRampToValueAtTime(0.3, now + i*0.1 + 0.02);
                    g.gain.exponentialRampToValueAtTime(0.001, now + i*0.1 + 0.4);
                    o.connect(g); g.connect(masterGain); o.start(now + i*0.1); o.stop(now + i*0.1 + 0.45);
                });
                break;
            }
            case 'shot': {
                // Plasma blaster - high-pitched burst
                const o = ctx.createOscillator(); const g = ctx.createGain();
                o.type = 'sawtooth';
                o.frequency.setValueAtTime(1200, now); o.frequency.exponentialRampToValueAtTime(200, now + 0.1);
                g.gain.setValueAtTime(0.4, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
                o.connect(g); g.connect(masterGain); o.start(now); o.stop(now + 0.15);
                break;
            }
            case 'explosion': {
                // Deep boom with noise character
                const bufSize = ctx.sampleRate * 0.5;
                const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
                const data = buf.getChannelData(0);
                for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.1));
                const src = ctx.createBufferSource();
                src.buffer = buf;
                const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 300;
                const g = ctx.createGain();
                g.gain.setValueAtTime(1.5, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
                src.connect(filter); filter.connect(g); g.connect(masterGain); src.start(now);
                break;
            }
            case 'surge': {
                // Rising power surge tone
                const o = ctx.createOscillator(); const g = ctx.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(110, now); o.frequency.exponentialRampToValueAtTime(440, now + 0.5);
                g.gain.setValueAtTime(0.1, now); g.gain.linearRampToValueAtTime(0.4, now + 0.2);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
                o.connect(g); g.connect(masterGain); o.start(now); o.stop(now + 0.9);
                break;
            }
            case 'upgrade': {
                // Three ascending power-up tones
                [330, 440, 660, 880].forEach((freq, i) => {
                    const o = ctx.createOscillator(); const g = ctx.createGain();
                    o.type = 'square'; o.frequency.value = freq;
                    g.gain.setValueAtTime(0, now + i*0.07); g.gain.linearRampToValueAtTime(0.2, now + i*0.07 + 0.01);
                    g.gain.exponentialRampToValueAtTime(0.001, now + i*0.07 + 0.15);
                    o.connect(g); g.connect(masterGain); o.start(now + i*0.07); o.stop(now + i*0.07 + 0.18);
                });
                break;
            }
        }
    }

    public toggleMusic() {
        this.musicEnabled = !this.musicEnabled;
        const btn = document.getElementById('btn-music');
        if (btn) { btn.innerText = `MUSIC: ${this.musicEnabled ? 'ON' : 'OFF'}`; btn.style.background = this.musicEnabled ? '#27ae60' : '#8e44ad'; }
        if (this.musicEnabled) {
            const ctx = this.getAudioCtx();
            if (!ctx) return;
            this.startCinematicMusic();
        } else {
            this.musicNodes.forEach(n => {
                if (typeof n === 'number') clearTimeout(n);
                else { try { (n as any).stop(); } catch(e) {} }
            });
            this.musicNodes = [];
        }
    }

    private startCinematicMusic() {
        if (!this.audioCtx) return;
        const ctx = this.audioCtx;
        // Scale: Am pentatonic - A, C, D, E, G (cyberpunk/atmospheric)
        const scale = [55, 65.41, 73.42, 82.41, 98.00]; // A1, C2, D2, E2, G2
        const scaleHigh = scale.map(f => f * 4); // A3 range

        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.15;
        masterGain.connect(ctx.destination);
        this.musicNodes.push(masterGain);

        // Reverb convolver (simple feedback delay for depth)
        const delay = ctx.createDelay(1.0);
        delay.delayTime.value = 0.375;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.35;
        delay.connect(feedback);
        feedback.connect(delay);
        delay.connect(masterGain);

        // --- BASS DRONE ---
        const bass = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bass.type = 'sine';
        bass.frequency.value = 55; // A1
        bassGain.gain.value = 0.4;
        bass.connect(bassGain);
        bassGain.connect(masterGain);
        bass.start();
        this.musicNodes.push(bass);

        // Bass LFO wobble
        const bassLFO = ctx.createOscillator();
        const bassLFOGain = ctx.createGain();
        bassLFO.frequency.value = 0.1;
        bassLFOGain.gain.value = 3;
        bassLFO.connect(bassLFOGain);
        bassLFOGain.connect(bass.frequency);
        bassLFO.start();
        this.musicNodes.push(bassLFO);

        // --- ATMOSPHERIC PAD ---
        const padFreqs = [220, 261.63, 329.63]; // A3, C4, E4 (Am chord)
        padFreqs.forEach((freq, i) => {
            const pad = ctx.createOscillator();
            const padGain = ctx.createGain();
            pad.type = 'triangle';
            pad.frequency.value = freq;
            padGain.gain.value = 0.06;
            // Slight detuning for chorus effect
            pad.detune.value = (i - 1) * 7;
            pad.connect(padGain);
            padGain.connect(delay);
            padGain.connect(masterGain);
            pad.start();
            this.musicNodes.push(pad);
        });

        // --- ARPEGGIO ---
        let arpIdx = 0;
        const playArp = () => {
            if (!this.musicEnabled || !this.audioCtx) return;
            const ctx2 = this.audioCtx;
            const now = ctx2.currentTime;
            const freq = scaleHigh[arpIdx % scaleHigh.length];
            const o = ctx2.createOscillator();
            const g = ctx2.createGain();
            o.type = 'square';
            o.frequency.value = freq;
            o.detune.value = -12; // 1 octave down from scaleHigh
            g.gain.setValueAtTime(0, now);
            g.gain.linearRampToValueAtTime(0.08, now + 0.01);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            o.connect(g);
            g.connect(delay);
            g.connect(masterGain);
            o.start(now);
            o.stop(now + 0.2);
            arpIdx++;
            const timeout = setTimeout(playArp, [200, 200, 200, 400][arpIdx % 4]);
            this.musicNodes.push(timeout as any);
        };
        const arpStart = setTimeout(playArp, 1000);
        this.musicNodes.push(arpStart as any);

        // --- KICK DRUM (subtle) ---
        const playKick = () => {
            if (!this.musicEnabled || !this.audioCtx) return;
            const ctx2 = this.audioCtx;
            const now = ctx2.currentTime;
            const o = ctx2.createOscillator();
            const g = ctx2.createGain();
            o.type = 'sine';
            o.frequency.setValueAtTime(120, now);
            o.frequency.exponentialRampToValueAtTime(0.01, now + 0.1);
            g.gain.setValueAtTime(0.5, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            o.connect(g);
            g.connect(masterGain);
            o.start(now);
            o.stop(now + 0.2);
            const timeout = setTimeout(playKick, 500);
            this.musicNodes.push(timeout as any);
        };
        const kickStart = setTimeout(playKick, 500);
        this.musicNodes.push(kickStart as any);

        // --- HI-HAT (subtle) ---
        const playHat = () => {
            if (!this.musicEnabled || !this.audioCtx) return;
            const ctx2 = this.audioCtx;
            const now = ctx2.currentTime;
            const bufSize = Math.floor(ctx2.sampleRate * 0.05);
            const buf = ctx2.createBuffer(1, bufSize, ctx2.sampleRate);
            const d = buf.getChannelData(0);
            for (let i = 0; i < bufSize; i++) d[i] = Math.random() * 2 - 1;
            const src = ctx2.createBufferSource();
            src.buffer = buf;
            const filter = ctx2.createBiquadFilter();
            filter.type = 'highpass';
            filter.frequency.value = 8000;
            const g = ctx2.createGain();
            g.gain.setValueAtTime(0.04, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
            src.connect(filter);
            filter.connect(g);
            g.connect(masterGain);
            src.start(now);
            const timeout = setTimeout(playHat, 250);
            this.musicNodes.push(timeout as any);
        };
        const hatStart = setTimeout(playHat, 250);
        this.musicNodes.push(hatStart as any);
    }

    private updateTutorialDOM() {
        const step = this.tutorialSteps[this.tutorialStep];
        const stepEl = document.getElementById('tutorial-step');
        const textEl = document.getElementById('tutorial-text');
        if (stepEl) stepEl.innerText = `${step.title} — ${this.tutorialStep + 1}/${this.tutorialSteps.length}`;
        if (textEl) textEl.innerText = step.text;
    }

    public nextTutorialStep() {
        const panel = document.getElementById('tutorial-panel');
        if (!panel) return;
        if (this.tutorialStep < this.tutorialSteps.length - 1) {
            this.tutorialStep++;
            this.updateTutorialDOM();
        } else {
            panel.style.display = 'none';
            this.logFeed('TUTORIAL COMPLETE — BUILD YOUR EMPIRE');
        }
    }

    public showTutorial() {
        const panel = document.getElementById('tutorial-panel');
        if (!panel) return;
        this.tutorialStep = 0;
        this.updateTutorialDOM();
        panel.style.display = 'block';
    }

    public buyUpgrade(type: string) {
        const prices: Record<string, { cost: number; label: string }> = {
            research:   { cost: 5000, label: 'RESEARCH BOOST (+500 research)' },
            compute:    { cost: 3000, label: 'COMPUTE BOOST (+200 compute)' },
            repair:     { cost: 2000, label: 'CITY REPAIR (clear all glitches)' },
            efficiency: { cost: 8000, label: 'EFFICIENCY CORE (+15% city efficiency)' },
            antiglitch: { cost: 3000, label: 'ANTI-GLITCH MODULE (clear all glitches)' },
        };
        const item = prices[type];
        if (!item) return;
        if (globalResources.revenue < item.cost) {
            this.showNotification(`INSUFFICIENT FUNDS — NEED $${item.cost.toLocaleString()}`, true);
            return;
        }
        globalResources.revenue -= item.cost;
        if (type === 'research') globalResources.research += 500;
        else if (type === 'compute') globalResources.compute += 200;
        else if (type === 'repair' || type === 'antiglitch') globalResources.glitchCount = 0;
        else if (type === 'efficiency') globalResources.cityEfficiency = Math.min(2.0, globalResources.cityEfficiency + 0.15);
        this.playSFX('upgrade');
        this.showNotification(`PURCHASED: ${item.label}`);
        this.phone?.refresh();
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
            const target = e.currentTarget as HTMLElement;
            target.classList.add('selected');
            selectedColor = parseInt(target.getAttribute('data-color') || '3498db', 16);
        }));

        if (deployBtn) deployBtn.addEventListener('click', () => {
            const nameInput = document.getElementById('char-name') as HTMLInputElement;
            this.playerName = nameInput?.value?.trim() || 'Architect-01';
            const accessorySelect = document.getElementById('char-accessory') as HTMLSelectElement;
            const accessoryVal = accessorySelect ? parseInt(accessorySelect.value, 10) : 0;
            const suitSelect = document.getElementById('char-suit') as HTMLSelectElement;
            const suitVal = suitSelect ? parseInt(suitSelect.value, 10) : 0;

            // Phase 20 — the doctrine is set before the first tick, because it
            // changes starting funds and every production multiplier.
            const archSelect = document.getElementById('char-archetype') as HTMLSelectElement;
            const arch = (archSelect?.value ?? 'corporate') as Archetype;
            globalResources.archetype = arch;
            globalResources.revenue = archetypeSpec(arch).startingFunds;
            this.logFeed(`DOCTRINE SET: ${archetypeSpec(arch).name} — ${archetypeSpec(arch).tagline}`);

            if (modal) { modal.style.opacity = '0'; setTimeout(() => { modal.style.display = 'none'; modal.style.opacity = '1'; }, 500); }
            if (this.onStartSimulation) this.onStartSimulation(this.playerName, selectedColor, accessoryVal, suitVal);
            setTimeout(() => this.showTutorial(), 1500);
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

    /**
     * Grey out build buttons for anything not yet researched (Phase 7).
     *
     * The button stays visible so the player can see what is coming and what
     * unlocks it, rather than having the menu silently grow.
     */
    private refreshBuildMenuLocks() {
        const unlocked = unlockedBuildings(globalResources);
        document.querySelectorAll<HTMLElement>('.build-btn[data-type]').forEach(btn => {
            const typeName = btn.getAttribute('data-type');
            const typeEnum = (BuildingType as any)[typeName!] as BuildingType;
            const config = Configs[typeEnum];
            if (!config?.requiresTech) return;

            const ok = globalResources.unlockedTech.includes(config.requiresTech)
                || unlocked.has(typeEnum);
            btn.classList.toggle('tech-locked', !ok);
            btn.title = ok
                ? `$${config.cost.toLocaleString()} | ${config.description}`
                : `LOCKED — research ${config.requiresTech.toUpperCase()}`;
        });
    }

    public update(renderer: any, selectedEid: number | null) {
        // Objectives, resources and the alert strip all live in HudMain now —
        // the old hard-coded mission array here disagreed with the advisor's
        // and paid nothing, so MissionSystem replaced both.
        this.hud.update();
        this.refreshBuildMenuLocks();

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
            
            // Live only while the player is standing in a yellow marker. This
            // used to read the parcel-purchase prompt, so the button was dim
            // even when H would have worked.
            const marker = renderer.markers?.active ?? null;
            if (enterBuildingBtn) {
                if (marker) {
                    enterBuildingBtn.innerText = marker.action === 'garage'
                        ? 'OPEN GARAGE' : `ENTER ${marker.label}`;
                    enterBuildingBtn.style.opacity = '1';
                    enterBuildingBtn.style.pointerEvents = 'auto';
                } else {
                    enterBuildingBtn.innerText = 'ENTER BUILDING [H]';
                    enterBuildingBtn.style.opacity = '0.3';
                    enterBuildingBtn.style.pointerEvents = 'none';
                }
            }
        }

        const infoEl = document.getElementById('node-stats');
        if (infoEl) {
            if (selectedEid !== null) {
                // The full input-output breakdown lives in the inspector panel.
                this.hud.inspector.select(selectedEid);
                const type = Renderable.type[selectedEid] as BuildingType; const config = BuildingConfigs[type];
                infoEl.innerHTML = `
                    <div style="color:#3498db; font-weight:bold;">${config?.name.toUpperCase() ?? 'STRUCTURE'}</div>
                    <div style="font-size:10px; opacity:0.7;">Details in the inspector panel &rarr;</div>`;
            } else {
                this.hud.inspector.select(null);
                const mode = renderer.isFPSMode ? (renderer.ridingCarId >= 0 ? "DRIVING" : (renderer.ridingBikeId >= 0 ? "BIKE" : (renderer.jetpackActive ? "JETPACK" : "WALKING"))) : "OVERVIEW";
                const grid = gridStatus(globalResources);
                const traffic = trafficStatus(globalResources);
                // These two used to be the literal strings "Optimal" and "45%".
                infoEl.innerHTML = `
                    <b>CITY INFRASTRUCTURE</b><br>
                    Traffic: <span style="color:${traffic.color};">${traffic.label}</span>
                        <span style="opacity:0.6;">(${Math.round(globalResources.congestion * 100)}% congested)</span><br>
                    Power Grid: <span style="color:${grid.color};">${grid.label}</span>
                        <span style="opacity:0.6;">(${Math.round(globalResources.gridLoad * 100)}% load)</span><br>
                    Employment: <span style="color:#2ecc71;">${globalResources.workforce > 0
                        ? Math.round((globalResources.employed / globalResources.workforce) * 100) : 0}%</span><br>
                    Renewables: <span style="color:#26a69a;">${Math.round(globalResources.renewableShare * 100)}%</span><br>
                    <hr style="border-color:rgba(255,255,255,0.1); margin:6px 0;">
                    Status: <span style="color: #00ffff;">${mode}</span> ·
                    Time: <span style="color: #f1c40f;">${Math.floor(renderer.timeOfDay)}:00</span>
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
        const notif = document.createElement('div');
        notif.className = 'notif';
        if (isError) notif.style.background = '#C0392B';
        notif.innerText = `>> ${msg.toUpperCase()}`;
        this.notificationBox.appendChild(notif);
        setTimeout(() => { notif.style.opacity = '0'; notif.style.transition = 'opacity 0.5s'; setTimeout(() => notif.remove(), 500); }, 3000);
        // Sound feedback
        if (isError) this.playSFX('error'); else this.playSFX('purchase');
    }
}
