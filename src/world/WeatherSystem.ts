import * as THREE from 'three';
import { TextureBuilder } from '../rendering/TextureBuilder';

export type WeatherKind = 'clear' | 'fair' | 'overcast' | 'rain' | 'storm';

/** What the weather needs to drive, kept structural so it never imports Renderer. */
export interface WeatherHost {
    scene: THREE.Scene;
    camera: THREE.Camera;
    dirLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    ambientLight: THREE.AmbientLight;
    /** Road/pavement material, darkened and made reflective when wet. */
    groundMaterial: THREE.MeshStandardMaterial;
    /** 0 = midnight, 1 = full daylight. Grades the fog colour with the sun. */
    daylight: number;
    log(msg: string): void;
    notify(msg: string, isError?: boolean): void;
}

/** Everything that varies between weather states, blended continuously. */
interface WeatherPreset {
    label: string;
    /** Cloud sheet opacity, 0-1. */
    cloud: number;
    /** Fraction of the rain pool that is active. */
    rain: number;
    /** Exponential fog density. */
    fog: number;
    /** Fog colour after dark. */
    fogColor: THREE.Color;
    /** Fog colour in full daylight. Graded against the host daylight value so
     *  midday haze is pale and blue rather than the night's purple. */
    fogDayColor: THREE.Color;
    /** Multipliers applied on top of the day/night lighting. */
    sunMul: number;
    ambientMul: number;
    /** Wind speed in world units per second. */
    wind: number;
    /** Target road wetness, 0-1. */
    wet: number;
    /** Lightning strikes per second, 0 for none. */
    strikeRate: number;
}

const PRESETS: Record<WeatherKind, WeatherPreset> = {
    clear:    { label: 'CLEAR',    cloud: 0.10, rain: 0.0,  fog: 0.00011, fogColor: new THREE.Color(0x14121e), fogDayColor: new THREE.Color(0xa8c0d6), sunMul: 1.00, ambientMul: 1.00, wind: 6,  wet: 0.00, strikeRate: 0 },
    fair:     { label: 'FAIR',     cloud: 0.38, rain: 0.0,  fog: 0.00017, fogColor: new THREE.Color(0x18151f), fogDayColor: new THREE.Color(0xaebfcd), sunMul: 0.90, ambientMul: 1.05, wind: 14, wet: 0.00, strikeRate: 0 },
    overcast: { label: 'OVERCAST', cloud: 0.80, rain: 0.0,  fog: 0.00040, fogColor: new THREE.Color(0x22222c), fogDayColor: new THREE.Color(0xb4b8be), sunMul: 0.45, ambientMul: 1.25, wind: 24, wet: 0.15, strikeRate: 0 },
    rain:     { label: 'RAIN',     cloud: 0.92, rain: 0.55, fog: 0.00095, fogColor: new THREE.Color(0x1c2030), fogDayColor: new THREE.Color(0x93a0ab), sunMul: 0.30, ambientMul: 1.30, wind: 38, wet: 0.85, strikeRate: 0 },
    storm:    { label: 'STORM',    cloud: 1.00, rain: 1.0,  fog: 0.00170, fogColor: new THREE.Color(0x14161f), fogDayColor: new THREE.Color(0x6f7885), sunMul: 0.18, ambientMul: 1.35, wind: 62, wet: 1.00, strikeRate: 0.22 },
};

/** Plausible next states, so the sky never jumps from storm to clear. */
const TRANSITIONS: Record<WeatherKind, WeatherKind[]> = {
    clear:    ['clear', 'fair', 'fair'],
    fair:     ['clear', 'fair', 'overcast'],
    overcast: ['fair', 'overcast', 'rain'],
    rain:     ['overcast', 'rain', 'storm'],
    storm:    ['rain', 'rain', 'overcast'],
};

const RAIN_POOL = 4200;

/**
 * Weather: cloud layers, rain, wind, lightning, wetness, and the fog and
 * lighting grade that go with them.
 *
 * States blend continuously rather than snapping, and drift on their own
 * through plausible transitions, so the sky is always changing without ever
 * lurching. Everything downstream — fog, sun strength, road reflectivity, sea
 * state, rain slant — is driven from the single blended preset.
 */
export class WeatherSystem {
    public current: WeatherKind = 'fair';
    private previous: WeatherKind = 'fair';
    /** 0 = fully `previous`, 1 = fully `current`. */
    private blend = 1;
    private holdTimer = 40;

    /** Live blended values, read by the renderer and the water. */
    public windDir = new THREE.Vector2(0.8, 0.6).normalize();
    public windStrength = 14;
    public wetness = 0;

    private cloudLayers: THREE.Mesh[] = [];
    private cloudScroll: THREE.Vector2[] = [];
    private rain!: THREE.Points;
    private rainVel: Float32Array;
    private lightningLight: THREE.DirectionalLight;
    private flash = 0;
    private strikeTimer = 0;
    private time = 0;

    /** Baseline road finish, captured so wetness can be applied relatively. */
    private dryRoughness: number;
    private dryMetalness: number;
    private dryColor = new THREE.Color(1, 1, 1);

    constructor(private host: WeatherHost) {
        this.dryRoughness = host.groundMaterial.roughness;
        this.dryMetalness = host.groundMaterial.metalness;
        this.dryColor.copy(host.groundMaterial.color);

        this.buildClouds();
        this.rainVel = new Float32Array(RAIN_POOL);
        this.buildRain();

        this.lightningLight = new THREE.DirectionalLight(0xdfeaff, 0);
        this.lightningLight.position.set(600, 1800, -400);
        host.scene.add(this.lightningLight);
    }

    // ── Construction ─────────────────────────────────────────────────────────

    /**
     * Two scrolling sheets at different heights and speeds. The parallax
     * between them is what sells depth — a single layer reads as flat paper.
     */
    private buildClouds() {
        // Both sheets sit above WORLD.PEAK_MAX (1500), so they never slice
        // through the mountain ridges — the peaks read as being under the
        // cloud base, which is what you want, rather than clipping it.
        const specs = [
            { y: 1700, size: 30000, repeat: 3.0, coverage: 0.56, speed: 1.0,  opacity: 1.0, seed: 1 },
            { y: 2400, size: 46000, repeat: 2.0, coverage: 0.44, speed: 0.55, opacity: 0.8, seed: 7 },
        ];

        specs.forEach((s, i) => {
            const tex = TextureBuilder.generateCloudTexture(s.seed, s.coverage, 0.45);
            tex.repeat.set(s.repeat, s.repeat);
            const mat = new THREE.MeshBasicMaterial({
                map: tex,
                transparent: true,
                opacity: 0,
                depthWrite: false,
                side: THREE.DoubleSide,
                fog: false,
            });
            const geo = new THREE.PlaneGeometry(s.size, s.size);
            geo.rotateX(Math.PI / 2);      // face down at the world
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.y = s.y;
            mesh.renderOrder = -10 + i;    // behind everything else
            mesh.frustumCulled = false;
            this.host.scene.add(mesh);
            this.cloudLayers.push(mesh);
            this.cloudScroll.push(new THREE.Vector2(0, 0));
            (mesh as any).speedMul = s.speed;
            (mesh as any).baseOpacity = s.opacity;
        });
    }

    private buildRain() {
        const pos = new Float32Array(RAIN_POOL * 3);
        for (let i = 0; i < RAIN_POOL; i++) {
            pos[i * 3] = (Math.random() - 0.5) * 900;
            pos[i * 3 + 1] = Math.random() * 500;
            pos[i * 3 + 2] = (Math.random() - 0.5) * 900;
            this.rainVel[i] = 150 + Math.random() * 110;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        this.rain = new THREE.Points(geo, new THREE.PointsMaterial({
            color: 0xaecbe8, size: 0.9, transparent: true, opacity: 0.5,
            depthWrite: false, sizeAttenuation: true,
        }));
        this.rain.frustumCulled = false;
        this.rain.visible = false;
        this.host.scene.add(this.rain);
    }

    // ── State ────────────────────────────────────────────────────────────────

    /** Blended preset for the current moment. */
    private blended(): WeatherPreset {
        const a = PRESETS[this.previous], b = PRESETS[this.current], t = this.blend;
        const lerp = (x: number, y: number) => x + (y - x) * t;
        return {
            label: t > 0.5 ? b.label : a.label,
            cloud: lerp(a.cloud, b.cloud),
            rain: lerp(a.rain, b.rain),
            fog: lerp(a.fog, b.fog),
            fogColor: a.fogColor.clone().lerp(b.fogColor, t),
            fogDayColor: a.fogDayColor.clone().lerp(b.fogDayColor, t),
            sunMul: lerp(a.sunMul, b.sunMul),
            ambientMul: lerp(a.ambientMul, b.ambientMul),
            wind: lerp(a.wind, b.wind),
            wet: lerp(a.wet, b.wet),
            strikeRate: lerp(a.strikeRate, b.strikeRate),
        };
    }

    public get label(): string { return this.blended().label; }

    /** Multiplier the water uses to scale its swell with the wind. */
    public get seaState(): number {
        return 0.7 + (this.windStrength / 62) * 1.5;
    }

    /** True while rain is falling. */
    public get isWet(): boolean { return this.blended().rain > 0.1; }

    public setWeather(kind: WeatherKind, announce = true) {
        if (kind === this.current) return;
        this.previous = this.current;
        this.current = kind;
        this.blend = 0;
        this.holdTimer = 55 + Math.random() * 90;
        if (announce) {
            this.host.notify(`${this.icon(kind)} ${PRESETS[kind].label}`);
            this.host.log(`WEATHER SHIFTING TO ${PRESETS[kind].label}.`);
        }
    }

    private icon(k: WeatherKind): string {
        return k === 'clear' ? '☀' : k === 'fair' ? '⛅' : k === 'overcast' ? '☁' : k === 'rain' ? '🌧' : '⛈';
    }

    /** Manual cycle, bound to the weather key. */
    public cycle() {
        const order: WeatherKind[] = ['clear', 'fair', 'overcast', 'rain', 'storm'];
        this.setWeather(order[(order.indexOf(this.current) + 1) % order.length]);
    }

    // ── Per-frame ────────────────────────────────────────────────────────────

    /**
     * @param applyGrade set false while the camera is underwater, so the
     *        weather does not fight the submerged fog for the same object.
     */
    public update(dt: number, focus: THREE.Vector3, isNight: boolean, applyGrade = true) {
        this.time += dt;

        // Blend into the current state, then drift to a plausible next one.
        if (this.blend < 1) {
            this.blend = Math.min(1, this.blend + dt / 12);
        } else {
            this.holdTimer -= dt;
            if (this.holdTimer <= 0) {
                const options = TRANSITIONS[this.current];
                this.setWeather(options[Math.floor(Math.random() * options.length)], true);
            }
        }

        const w = this.blended();
        this.windStrength = w.wind;
        // Wind veers slowly, so rain slant and cloud drift are never static.
        const veer = Math.sin(this.time * 0.05) * 0.5;
        this.windDir.set(Math.cos(veer), Math.sin(veer)).normalize();
        this.wetness = w.wet;

        this.updateClouds(dt, focus, w, isNight);
        this.updateRain(dt, focus, w);
        this.updateLightning(dt, w);
        if (applyGrade) this.updateGrade(dt, w, isNight);
    }

    private updateClouds(dt: number, focus: THREE.Vector3, w: WeatherPreset, isNight: boolean) {
        this.cloudLayers.forEach((mesh, i) => {
            const mat = mesh.material as THREE.MeshBasicMaterial;
            const speedMul = (mesh as any).speedMul as number;
            const baseOpacity = (mesh as any).baseOpacity as number;

            // Scroll on the wind via UV offset, so the sheet never runs out.
            const scroll = this.cloudScroll[i];
            scroll.x += this.windDir.x * this.windStrength * speedMul * dt * 0.00008;
            scroll.y += this.windDir.y * this.windStrength * speedMul * dt * 0.00008;
            if (mat.map) mat.map.offset.set(scroll.x, scroll.y);

            mesh.position.x = focus.x;
            mesh.position.z = focus.z;

            mat.opacity = THREE.MathUtils.lerp(mat.opacity, w.cloud * baseOpacity, Math.min(1, 1.2 * dt));

            // Clouds pick up the light: warm at sunset, near-black under storm,
            // dim blue at night. Flat white clouds read as fake immediately.
            const lightness = isNight ? 0.16 : THREE.MathUtils.lerp(0.95, 0.32, w.cloud);
            const lit = new THREE.Color().setHSL(0.07, 0.35, lightness);
            if (this.flash > 0.01) lit.lerp(new THREE.Color(0xffffff), Math.min(1, this.flash * 2));
            mat.color.lerp(lit, Math.min(1, 3 * dt));
        });
    }

    private updateRain(dt: number, focus: THREE.Vector3, w: WeatherPreset) {
        const active = Math.floor(RAIN_POOL * w.rain);
        this.rain.visible = active > 0;
        if (active <= 0) return;

        this.rain.geometry.setDrawRange(0, active);
        this.rain.position.set(focus.x, 0, focus.z);

        const pos = this.rain.geometry.attributes.position.array as Float32Array;
        // Rain leans with the wind, which is most of what makes it feel real.
        const slantX = this.windDir.x * this.windStrength * 0.55;
        const slantZ = this.windDir.y * this.windStrength * 0.55;

        for (let i = 0; i < active; i++) {
            const k = i * 3;
            pos[k] += slantX * dt;
            pos[k + 1] -= this.rainVel[i] * dt;
            pos[k + 2] += slantZ * dt;
            if (pos[k + 1] < -20) {
                // Respawn overhead and upwind, so the column keeps feeding.
                pos[k] = (Math.random() - 0.5) * 900 - slantX * 2;
                pos[k + 1] = 420 + Math.random() * 120;
                pos[k + 2] = (Math.random() - 0.5) * 900 - slantZ * 2;
            }
        }
        this.rain.geometry.attributes.position.needsUpdate = true;

        const mat = this.rain.material as THREE.PointsMaterial;
        mat.opacity = 0.28 + w.rain * 0.34;
        mat.size = 0.8 + w.rain * 0.9;
    }

    private updateLightning(dt: number, w: WeatherPreset) {
        if (w.strikeRate > 0 && this.flash <= 0) {
            this.strikeTimer -= dt;
            if (this.strikeTimer <= 0) {
                this.strikeTimer = (1 / w.strikeRate) * (0.4 + Math.random() * 1.6);
                this.flash = 0.55;
                // Each strike comes from a fresh bearing.
                const a = Math.random() * Math.PI * 2;
                this.lightningLight.position.set(Math.cos(a) * 1400, 1600, Math.sin(a) * 1400);
                this.host.log('<span style="color:#cfe4ff;">⚡ LIGHTNING OVER THE BAY</span>');
            }
        }

        if (this.flash > 0) {
            this.flash -= dt * 2.6;
            // Double strobe: bright, dip, bright again — a single fade looks wrong.
            const t = Math.max(0, this.flash);
            const strobe = t > 0.34 ? 1 : t > 0.22 ? 0.15 : t > 0.1 ? 0.75 : t / 0.1;
            this.lightningLight.intensity = strobe * 9;
        } else {
            this.lightningLight.intensity = 0;
        }
    }

    /** Fog, light multipliers and the wet-road finish. */
    private updateGrade(dt: number, w: WeatherPreset, isNight: boolean) {
        const k = Math.min(1, 1.5 * dt);

        // Fog is owned here whenever the weather is doing something; the
        // renderer only takes it back for the underwater grade.
        const fog = this.host.scene.fog as THREE.FogExp2 | null;
        if (fog && (fog as any).isFogExp2) {
            fog.density = THREE.MathUtils.lerp(fog.density, w.fog, k);
            // Haze takes the sun's colour: pale blue at noon, near black at
            // midnight. A single fixed fog colour is what made every daytime
            // frame read as permanent dusk.
            const target = w.fogColor.clone().lerp(w.fogDayColor, this.host.daylight ?? 1);
            fog.color.lerp(target, k);
            const bg = this.host.scene.background as THREE.Color | null;
            if (bg && (bg as any).isColor) bg.lerp(target, k);
        }

        // Overcast flattens and cools the key light; clear skies leave it alone.
        // Applied as a scale on whatever the day/night cycle just set.
        this.host.dirLight.intensity *= THREE.MathUtils.lerp(1, w.sunMul, k * 0.8);
        this.host.ambientLight.intensity *= THREE.MathUtils.lerp(1, w.ambientMul, k * 0.8);
        this.host.hemiLight.intensity *= THREE.MathUtils.lerp(1, w.ambientMul, k * 0.8);

        // Wet asphalt: darker, smoother, far more reflective. This is the
        // cheapest strong cue that it has been raining.
        const g = this.host.groundMaterial;
        const wet = this.wetness;
        g.roughness = THREE.MathUtils.lerp(g.roughness, THREE.MathUtils.lerp(this.dryRoughness, 0.08, wet), k);
        g.metalness = THREE.MathUtils.lerp(g.metalness, THREE.MathUtils.lerp(this.dryMetalness, 0.65, wet), k);
        const target = this.dryColor.clone().multiplyScalar(1 - wet * (isNight ? 0.25 : 0.42));
        g.color.lerp(target, k);
    }
}
