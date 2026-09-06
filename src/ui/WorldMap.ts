import { WORLD, terrainHeight, terrainColor, cheb, WORLD_PLACES } from '../world/WorldConfig';
import { MAP_LAYERS, type MapLayer } from '../rendering/MapLayers';

/** Everything the map needs to draw, supplied by the renderer on each redraw. */
export interface MapContext {
    playerX: number;
    playerZ: number;
    /** Camera heading in radians, for the player arrow. */
    heading: number;
    forEachBuilding(fn: (x: number, z: number, colour: string) => void): void;
    forEachLandmark(fn: (x: number, z: number, name: string) => void): void;
    forEachBoat(fn: (x: number, z: number, isPlayer: boolean) => void): void;
    forEachHero(fn: (x: number, z: number, villain: boolean, down: boolean, name: string) => void): void;
}

/**
 * Full-screen pan-and-zoom world map.
 *
 * The terrain layer is rasterised once from the same height field the 3D world
 * uses, then cached — so the map is genuinely a picture of the island (beaches,
 * bay, mountain ridges and snow lines all in the right place) rather than a
 * hand-drawn approximation that drifts out of sync.
 */
export class WorldMap {
    public isOpen = false;
    /**
     * Active data layer (Phase 13). The renderer reads this when it builds the
     * map context, so switching a tab re-colours the same footprints.
     */
    public layer: MapLayer = 'normal';
    private tabsEl: HTMLElement | null = null;
    public waypoint: { x: number; z: number } | null = null;

    private canvas: HTMLCanvasElement | null = null;
    private ctx: CanvasRenderingContext2D | null = null;
    private terrainLayer: HTMLCanvasElement | null = null;

    /** World units visible across the canvas width; smaller = zoomed in. */
    private span = WORLD.MOUNT_END * 2.05;
    private centreX = 0;
    private centreZ = 0;

    private dragging = false;
    private dragMoved = false;
    private lastX = 0;
    private lastY = 0;
    private lastCtx: MapContext | null = null;

    /** Extent covered by the cached terrain raster. */
    private static readonly EXTENT = WORLD.MOUNT_END + 400;
    /** Resolution of the cached raster — upscaled when drawn. */
    private static readonly RASTER = 320;

    constructor(private canvasId: string) {}

    private ensureCanvas(): boolean {
        if (this.canvas) return true;
        const el = document.getElementById(this.canvasId) as HTMLCanvasElement | null;
        if (!el) return false;
        this.canvas = el;
        this.ctx = el.getContext('2d');
        this.bindInput(el);
        return !!this.ctx;
    }

    private bindInput(el: HTMLCanvasElement) {
        el.addEventListener('mousedown', (e) => {
            this.dragging = true; this.dragMoved = false;
            this.lastX = e.clientX; this.lastY = e.clientY;
        });
        window.addEventListener('mouseup', () => { this.dragging = false; });
        el.addEventListener('mousemove', (e) => {
            if (!this.dragging) return;
            const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
            if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
            const perPixel = this.span / el.width;
            this.centreX -= dx * perPixel;
            this.centreZ -= dy * perPixel;
            this.lastX = e.clientX; this.lastY = e.clientY;
            this.redraw();
        });
        el.addEventListener('wheel', (e) => {
            e.preventDefault();
            const factor = e.deltaY > 0 ? 1.18 : 1 / 1.18;
            this.span = Math.max(1200, Math.min(WORLD.MOUNT_END * 2.4, this.span * factor));
            this.redraw();
        }, { passive: false });
        // A click that did not pan sets a waypoint; right-click clears it.
        el.addEventListener('click', (e) => {
            if (this.dragMoved) return;
            const r = el.getBoundingClientRect();
            const px = (e.clientX - r.left) * (el.width / r.width);
            const py = (e.clientY - r.top) * (el.height / r.height);
            this.waypoint = this.screenToWorld(px, py);
            this.redraw();
        });
        el.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this.waypoint = null;
            this.redraw();
        });
    }

    // ── Coordinate helpers ───────────────────────────────────────────────────

    private scale(): number {
        return (this.canvas ? this.canvas.width : 620) / this.span;
    }

    private toScreen(wx: number, wz: number): [number, number] {
        const s = this.scale();
        const W = this.canvas!.width, H = this.canvas!.height;
        return [W / 2 + (wx - this.centreX) * s, H / 2 + (wz - this.centreZ) * s];
    }

    private screenToWorld(px: number, py: number): { x: number; z: number } {
        const s = this.scale();
        const W = this.canvas!.width, H = this.canvas!.height;
        return { x: this.centreX + (px - W / 2) / s, z: this.centreZ + (py - H / 2) / s };
    }

    // ── Terrain raster ───────────────────────────────────────────────────────

    /**
     * Rasterise the height field once. Sampling `terrainHeight` per pixel is far
     * too slow to repeat every frame, but it is fine as a one-off: the result is
     * cached for the lifetime of the session.
     */
    private buildTerrainLayer(): HTMLCanvasElement {
        const N = WorldMap.RASTER;
        const E = WorldMap.EXTENT;
        const cv = document.createElement('canvas');
        cv.width = N; cv.height = N;
        const c = cv.getContext('2d')!;
        const img = c.createImageData(N, N);

        for (let j = 0; j < N; j++) {
            const wz = -E + (2 * E * j) / (N - 1);
            for (let i = 0; i < N; i++) {
                const wx = -E + (2 * E * i) / (N - 1);
                const h = terrainHeight(wx, wz);
                const cd = cheb(wx, wz);

                let r: number, g: number, b: number;
                if (cd <= WORLD.BEACH_START) {
                    // City plate — dark asphalt so the street grid reads on top
                    r = 26; g = 30; b = 38;
                } else if (h < WORLD.SEA_LEVEL) {
                    // Water: depth-shaded, brighter in the shallows
                    const depth = Math.min(1, (WORLD.SEA_LEVEL - h) / 46);
                    r = Math.round(30 + (1 - depth) * 40);
                    g = Math.round(110 + (1 - depth) * 80);
                    b = Math.round(150 + (1 - depth) * 60);
                } else {
                    const [cr, cg, cb] = terrainColor(h, cd);
                    // Cheap hill shading from the east-west gradient
                    const slope = terrainHeight(wx + 60, wz) - h;
                    const shade = 1 + Math.max(-0.45, Math.min(0.45, slope / 90));
                    r = Math.round(Math.min(255, cr * 255 * shade));
                    g = Math.round(Math.min(255, cg * 255 * shade));
                    b = Math.round(Math.min(255, cb * 255 * shade));
                }

                const k = (j * N + i) * 4;
                img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
            }
        }
        c.putImageData(img, 0, 0);
        return cv;
    }

    // ── Public API ───────────────────────────────────────────────────────────

    /**
     * Build the layer tab strip once, above the canvas. Kept in the DOM rather
     * than drawn into the canvas so the tabs stay crisp and clickable.
     */
    private ensureTabs() {
        if (this.tabsEl) return;
        const panel = document.getElementById('city-map-panel');
        if (!panel) return;

        const bar = document.createElement('div');
        bar.id = 'map-layers';
        bar.innerHTML = MAP_LAYERS.map(l =>
            `<button class="map-layer-tab${l.id === this.layer ? ' active' : ''}" data-layer="${l.id}">${l.label}</button>`
        ).join('') + '<div id="map-legend"></div>';
        panel.appendChild(bar);
        this.tabsEl = bar;

        bar.addEventListener('click', (e) => {
            const btn = (e.target as HTMLElement).closest('[data-layer]') as HTMLElement | null;
            if (!btn) return;
            this.layer = btn.dataset.layer as MapLayer;
            bar.querySelectorAll('.map-layer-tab').forEach(t =>
                t.classList.toggle('active', (t as HTMLElement).dataset.layer === this.layer));
            this.updateLegend();
            this.redraw();
        });
        this.updateLegend();
    }

    private updateLegend() {
        const el = document.getElementById('map-legend');
        const spec = MAP_LAYERS.find(l => l.id === this.layer);
        if (el && spec) el.textContent = spec.legend;
    }

    public open(ctx: MapContext) {
        this.ensureTabs();
        const panel = document.getElementById('city-map-panel');
        if (!panel || !this.ensureCanvas()) return;
        panel.style.display = 'flex';
        this.isOpen = true;
        // Centre on the player each time it is opened.
        this.centreX = ctx.playerX;
        this.centreZ = ctx.playerZ;
        this.redraw(ctx);
    }

    public close() {
        const panel = document.getElementById('city-map-panel');
        if (panel) panel.style.display = 'none';
        this.isOpen = false;
    }

    public toggle(ctx: MapContext) {
        if (this.isOpen) this.close(); else this.open(ctx);
    }

    public redraw(ctx?: MapContext) {
        if (ctx) this.lastCtx = ctx;
        const c = this.lastCtx;
        if (!c || !this.ensureCanvas() || !this.ctx || !this.canvas) return;

        if (!this.terrainLayer) this.terrainLayer = this.buildTerrainLayer();

        const g = this.ctx;
        const W = this.canvas.width, H = this.canvas.height;
        const s = this.scale();

        g.clearRect(0, 0, W, H);
        g.fillStyle = '#04070d';
        g.fillRect(0, 0, W, H);

        // Terrain raster, positioned and scaled into view
        const E = WorldMap.EXTENT;
        const [tx, ty] = this.toScreen(-E, -E);
        g.imageSmoothingEnabled = true;
        g.drawImage(this.terrainLayer, tx, ty, 2 * E * s, 2 * E * s);

        this.drawStreetGrid(g, s);
        this.drawShoreline(g);

        // Buildings
        const size = Math.max(2, Math.min(9, 220 * s));
        c.forEachBuilding((x, z, colour) => {
            const [sx, sy] = this.toScreen(x, z);
            if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) return;
            g.fillStyle = colour;
            g.fillRect(sx - size / 2, sy - size / 2, size, size);
        });

        // Boats
        c.forEachBoat((x, z, isPlayer) => {
            const [sx, sy] = this.toScreen(x, z);
            g.fillStyle = isPlayer ? '#ffffff' : 'rgba(220,245,255,0.85)';
            g.beginPath();
            g.arc(sx, sy, isPlayer ? 4.5 : 2.4, 0, Math.PI * 2);
            g.fill();
        });

        // Heroes and villains
        c.forEachHero((x, z, villain, down) => {
            if (down) return;
            const [sx, sy] = this.toScreen(x, z);
            g.fillStyle = villain ? '#ff3b3b' : '#4fd8ff';
            g.shadowColor = g.fillStyle as string;
            g.shadowBlur = 10;
            g.beginPath();
            g.arc(sx, sy, 4, 0, Math.PI * 2);
            g.fill();
            g.shadowBlur = 0;
        });

        // Landmarks
        c.forEachLandmark((x, z, name) => {
            const [sx, sy] = this.toScreen(x, z);
            this.star(g, sx, sy, 8, '#f1c40f');
            if (s > 0.02) {
                g.fillStyle = '#f1c40f';
                g.font = '9px monospace';
                g.textAlign = 'center';
                g.fillText(name.split(' ')[0], sx, sy + 17);
            }
        });

        this.drawPlaceNames(g);
        this.drawWaypoint(g);
        this.drawPlayer(g, c);
        this.drawFrame(g, W, H);
    }

    private drawStreetGrid(g: CanvasRenderingContext2D, s: number) {
        if (s < 0.03) return;   // hide the grid when zoomed out — it turns to mush
        const BS = 125, R = WORLD.CITY_HALF;
        g.strokeStyle = `rgba(0,220,140,${Math.min(0.3, s * 6)})`;
        g.lineWidth = 1;
        for (let x = -R; x <= R; x += BS) {
            const [sx, y0] = this.toScreen(x, -R);
            const [, y1] = this.toScreen(x, R);
            g.beginPath(); g.moveTo(sx, y0); g.lineTo(sx, y1); g.stroke();
        }
        for (let z = -R; z <= R; z += BS) {
            const [x0, sy] = this.toScreen(-R, z);
            const [x1] = this.toScreen(R, z);
            g.beginPath(); g.moveTo(x0, sy); g.lineTo(x1, sy); g.stroke();
        }
    }

    private drawShoreline(g: CanvasRenderingContext2D) {
        const c = WORLD.SHORE;
        const [x0, y0] = this.toScreen(-c, -c);
        const [x1, y1] = this.toScreen(c, c);
        g.strokeStyle = 'rgba(190,250,255,0.55)';
        g.lineWidth = 1.5;
        g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }

    private drawPlaceNames(g: CanvasRenderingContext2D) {
        g.font = 'bold 10px monospace';
        g.textAlign = 'center';
        for (const p of WORLD_PLACES) {
            const [sx, sy] = this.toScreen(p.x, p.z);
            const colour = p.kind === 'peak' ? '#e6e0ff'
                : p.kind === 'beach' ? '#ffe6a8'
                : p.kind === 'marina' ? '#a8f0ff' : '#c8ffd8';
            g.fillStyle = colour;
            g.shadowColor = 'rgba(0,0,0,0.9)';
            g.shadowBlur = 4;
            const icon = p.kind === 'peak' ? '▲' : p.kind === 'marina' ? '⚓' : p.kind === 'beach' ? '≈' : '◉';
            g.fillText(`${icon} ${p.name}`, sx, sy);
            g.shadowBlur = 0;
        }
    }

    private drawWaypoint(g: CanvasRenderingContext2D) {
        if (!this.waypoint) return;
        const [sx, sy] = this.toScreen(this.waypoint.x, this.waypoint.z);
        g.strokeStyle = '#ff3bd0';
        g.shadowColor = '#ff3bd0';
        g.shadowBlur = 12;
        g.lineWidth = 2;
        g.beginPath(); g.arc(sx, sy, 9, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(sx - 14, sy); g.lineTo(sx + 14, sy);
        g.moveTo(sx, sy - 14); g.lineTo(sx, sy + 14); g.stroke();
        g.shadowBlur = 0;
    }

    private drawPlayer(g: CanvasRenderingContext2D, c: MapContext) {
        const [sx, sy] = this.toScreen(c.playerX, c.playerZ);
        g.fillStyle = '#ffffff';
        g.strokeStyle = '#000';
        g.lineWidth = 1;
        g.shadowColor = '#ffffff';
        g.shadowBlur = 12;
        g.beginPath();
        g.moveTo(sx + Math.sin(c.heading) * 11, sy + Math.cos(c.heading) * 11);
        g.lineTo(sx + Math.sin(c.heading + 2.5) * 6, sy + Math.cos(c.heading + 2.5) * 6);
        g.lineTo(sx, sy);
        g.lineTo(sx + Math.sin(c.heading - 2.5) * 6, sy + Math.cos(c.heading - 2.5) * 6);
        g.closePath();
        g.fill(); g.stroke();
        g.shadowBlur = 0;
    }

    private drawFrame(g: CanvasRenderingContext2D, W: number, H: number) {
        g.strokeStyle = 'rgba(255,90,190,0.55)';
        g.lineWidth = 2;
        g.strokeRect(1, 1, W - 2, H - 2);
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.font = '10px monospace';
        g.textAlign = 'left';
        g.fillText(`SCALE ${Math.round(this.span)}u ACROSS · DRAG PAN · SCROLL ZOOM · CLICK WAYPOINT`, 8, H - 8);
    }

    private star(g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) {
        g.fillStyle = colour;
        g.shadowColor = colour;
        g.shadowBlur = 10;
        g.beginPath();
        for (let j = 0; j < 5; j++) {
            const a = (j * 4 / 5) * Math.PI - Math.PI / 2;
            const rr = j % 2 === 0 ? r : r / 2;
            const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
            if (j === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
    }
}
