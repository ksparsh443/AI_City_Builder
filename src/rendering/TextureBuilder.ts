import * as THREE from 'three';

export class TextureBuilder {
    static generateUrbanGroundTexture(): THREE.CanvasTexture {
        const canvas = document.createElement('canvas');
        canvas.width = 1024; canvas.height = 1024;
        const ctx = canvas.getContext('2d')!;

        // Base Asphalt with Noise
        ctx.fillStyle = '#1a1a1c';
        ctx.fillRect(0, 0, 1024, 1024);
        
        // Add grittiness
        for(let i=0; i<5000; i++) {
            ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
            ctx.fillRect(Math.random()*1024, Math.random()*1024, 1, 1);
        }

        const pxPerBlock = 256; 
        const roadWidth = 120;
        const sidewalkWidth = 30;

        ctx.lineWidth = 2;

        for (let i = 0; i <= 1024; i += pxPerBlock) {
            // Draw Roads (Horizontal)
            ctx.fillStyle = '#222226';
            ctx.fillRect(0, i - roadWidth/2, 1024, roadWidth);
            
            // Sidewalks
            ctx.fillStyle = '#333338';
            ctx.fillRect(0, i - roadWidth/2 - sidewalkWidth, 1024, sidewalkWidth);
            ctx.fillRect(0, i + roadWidth/2, 1024, sidewalkWidth);

            // Lane Markings (Dashed White)
            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.setLineDash([20, 20]);
            ctx.beginPath(); ctx.moveTo(0, i - 30); ctx.lineTo(1024, i - 30); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i + 30); ctx.lineTo(1024, i + 30); ctx.stroke();

            // Center Line (Solid Yellow)
            ctx.strokeStyle = '#f1c40f';
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();

            // Neon Curb Glow
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#00ffff';
            ctx.strokeStyle = '#00ffff';
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(0, i - roadWidth/2); ctx.lineTo(1024, i - roadWidth/2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i + roadWidth/2); ctx.lineTo(1024, i + roadWidth/2); ctx.stroke();
            ctx.shadowBlur = 0;
        }

        // Repeat for Vertical
        for (let i = 0; i <= 1024; i += pxPerBlock) {
            ctx.fillStyle = '#222226';
            ctx.fillRect(i - roadWidth/2, 0, roadWidth, 1024);
            
            ctx.fillStyle = '#333338';
            ctx.fillRect(i - roadWidth/2 - sidewalkWidth, 0, sidewalkWidth, 1024);
            ctx.fillRect(i + roadWidth/2, 0, sidewalkWidth, 1024);

            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.setLineDash([20, 20]);
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(i - 30, 0); ctx.lineTo(i - 30, 1024); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(i + 30, 0); ctx.lineTo(i + 30, 1024); ctx.stroke();

            ctx.strokeStyle = '#f1c40f';
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();

            ctx.shadowBlur = 15;
            ctx.shadowColor = '#00ffff';
            ctx.strokeStyle = '#00ffff';
            ctx.lineWidth = 4;
            ctx.shadowOffsetX = 0;
            ctx.beginPath(); ctx.moveTo(i - roadWidth/2, 0); ctx.lineTo(i - roadWidth/2, 1024); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(i + roadWidth/2, 0); ctx.lineTo(i + roadWidth/2, 1024); ctx.stroke();
            ctx.shadowBlur = 0;
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 16;
        return tex;
    }

    static generateBuildingTexture(baseColor: string): THREE.CanvasTexture {
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 512;
        const ctx = canvas.getContext('2d')!;
        
        // --- GLASS EXTERIOR BASE ---
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, '#0a0a10');
        grad.addColorStop(0.5, '#1a1a25');
        grad.addColorStop(1, '#0a0a10');
        ctx.fillStyle = grad; 
        ctx.fillRect(0, 0, 512, 512);
        
        // Structural Panels (Beams)
        ctx.strokeStyle = '#222228';
        ctx.lineWidth = 4;
        for(let x=0; x<=512; x+=64) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
        }
        for(let y=0; y<=512; y+=64) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
        }

        // --- REFLECTIVE WINDOWS ---
        ctx.lineWidth = 1;
        for(let x=4; x<512; x+=64) {
            for(let y=4; y<512; y+=64) {
                // Window Pane
                const winGrad = ctx.createLinearGradient(x, y, x+56, y+56);
                winGrad.addColorStop(0, 'rgba(50, 150, 255, 0.15)');
                winGrad.addColorStop(1, 'rgba(0, 20, 50, 0.4)');
                ctx.fillStyle = winGrad;
                ctx.fillRect(x, y, 56, 56);

                // Reflection Streak
                ctx.strokeStyle = 'rgba(255,255,255,0.15)';
                ctx.beginPath(); ctx.moveTo(x+5, y+5); ctx.lineTo(x+50, y+50); ctx.stroke();

                // Glowing Interiors (Randomly on)
                if (Math.random() > 0.7) {
                    const h = Math.random() > 0.8 ? 190 : 35; 
                    ctx.fillStyle = `hsl(${h}, 100%, 75%)`;
                    ctx.shadowBlur = 15;
                    ctx.shadowColor = ctx.fillStyle;
                    ctx.fillRect(x + 10, y + 30, 35, 10);
                    ctx.shadowBlur = 0;
                }
            }
        }

        // --- NEON VERTICAL STRIPS ---
        ctx.strokeStyle = '#00ffff';
        ctx.lineWidth = 2;
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#00ffff';
        for(let x=0; x<=512; x+=128) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
        }
        ctx.shadowBlur = 0;
        
        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 16;
        return tex;
    }

    static generatePixelBuildingTexture(baseColor: number): THREE.CanvasTexture {
        const canvas = document.createElement('canvas');
        canvas.width = 256; canvas.height = 512;
        const ctx = canvas.getContext('2d')!;

        const r = (baseColor >> 16) & 0xff;
        const g = (baseColor >> 8) & 0xff;
        const b = baseColor & 0xff;
        const hexColor = `rgb(${r},${g},${b})`;
        const dimColor = `rgb(${Math.floor(r*0.15)},${Math.floor(g*0.15)},${Math.floor(b*0.15)})`;

        // Dark base wall with subtle panel lines
        const grad = ctx.createLinearGradient(0, 0, 256, 512);
        grad.addColorStop(0, '#0d0d10');
        grad.addColorStop(0.5, '#14141a');
        grad.addColorStop(1, '#0d0d10');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 512);

        // Concrete panel seams
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1;
        for (let y = 0; y <= 512; y += 64) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
        }
        for (let x = 0; x <= 256; x += 64) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
        }

        // Window grid - varied states (lit, dim, off)
        const winW = 20, winH = 14, gapX = 22, gapY = 20;
        const startX = 8, startY = 8;
        for (let col = startX; col + winW < 256; col += gapX) {
            for (let row = startY; row + winH < 512; row += gapY) {
                const rng = Math.random();
                if (rng > 0.55) {
                    // Bright lit window (building's accent color)
                    const winGrad = ctx.createLinearGradient(col, row, col + winW, row + winH);
                    winGrad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
                    winGrad.addColorStop(1, `rgba(${Math.min(255,r+60)},${Math.min(255,g+60)},${Math.min(255,b+60)},0.7)`);
                    ctx.fillStyle = winGrad;
                    ctx.shadowBlur = 8;
                    ctx.shadowColor = hexColor;
                    ctx.fillRect(col, row, winW, winH);
                    ctx.shadowBlur = 0;
                    // Reflection highlight
                    ctx.fillStyle = 'rgba(255,255,255,0.2)';
                    ctx.fillRect(col + 2, row + 2, winW - 4, 3);
                } else if (rng > 0.25) {
                    // Dim blue/neutral office light
                    ctx.fillStyle = 'rgba(80,120,180,0.35)';
                    ctx.fillRect(col, row, winW, winH);
                } else {
                    // Dark/off window
                    ctx.fillStyle = 'rgba(5,5,8,0.9)';
                    ctx.fillRect(col, row, winW, winH);
                }
            }
        }

        // Neon vertical accent stripes
        ctx.shadowBlur = 12;
        ctx.shadowColor = hexColor;
        ctx.strokeStyle = hexColor;
        ctx.lineWidth = 2;
        [0, 64, 128, 192, 256].forEach(x => {
            if (Math.random() > 0.4) {
                ctx.globalAlpha = 0.6 + Math.random() * 0.4;
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
            }
        });
        ctx.globalAlpha = 1.0;
        ctx.shadowBlur = 0;

        // Rooftop equipment indicators (top 10%)
        ctx.fillStyle = hexColor;
        ctx.globalAlpha = 0.8;
        for (let i = 0; i < 6; i++) {
            const ex = Math.random() * 220 + 18;
            ctx.fillRect(ex, 8, 6, 3);
        }
        ctx.globalAlpha = 1.0;

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        return tex;
    }

    static generateHologramTexture(): THREE.CanvasTexture {
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 512;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = '#00ffff'; ctx.lineWidth = 8; ctx.strokeRect(20, 20, 472, 472);
        ctx.font = 'bold 50px monospace'; ctx.fillStyle = '#00ffff';
        ctx.fillText("NEURAL LINK", 80, 150); ctx.fillText("STATUS: OPTIMAL", 80, 250);
        return new THREE.CanvasTexture(canvas);
    }

    static generateInteriorFloorTexture(): THREE.CanvasTexture {
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 512;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#fdfdfd';
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = 'rgba(200,200,200,0.3)';
        ctx.lineWidth = 1;
        for(let i=0; i<15; i++) {
            ctx.beginPath(); ctx.moveTo(Math.random()*512, 0); ctx.bezierCurveTo(Math.random()*512, 100, Math.random()*512, 400, Math.random()*512, 512); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.05)';
        ctx.lineWidth = 2;
        for(let i=0; i<=512; i+=128) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        return tex;
    }

    static generateInteriorTexture(): THREE.CanvasTexture {
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 512;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = '#222'; ctx.lineWidth = 2;
        for(let i=0; i<512; i+=64) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke(); }
        return new THREE.CanvasTexture(canvas);
    }

    /**
     * Soft cloud sheet for the sky layers.
     *
     * Layered value noise thresholded into billows, so the result has real
     * shape and wispy edges instead of uniform haze. Alpha carries the cloud;
     * RGB stays white so the material can be tinted by weather and sun colour.
     * Tiles seamlessly — the layer scrolls forever on the wind.
     */
    static generateCloudTexture(seed = 0, coverage = 0.5, softness = 0.42): THREE.CanvasTexture {
        const S = 512;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = S;
        const ctx = canvas.getContext('2d')!;
        const img = ctx.createImageData(S, S);

        // Hash lattice wrapped to `period` so opposite edges match exactly.
        const hash = (ix: number, iy: number, period: number) => {
            const x = ((ix % period) + period) % period;
            const y = ((iy % period) + period) % period;
            let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed + 1, 144665633);
            h = Math.imul(h ^ (h >> 13), 1274126177);
            return ((h ^ (h >> 16)) >>> 0) / 4294967295;
        };
        const smooth = (t: number) => t * t * (3 - 2 * t);
        const noise = (x: number, y: number, period: number) => {
            const ix = Math.floor(x), iy = Math.floor(y);
            const fx = smooth(x - ix), fy = smooth(y - iy);
            const a = hash(ix, iy, period), b = hash(ix + 1, iy, period);
            const c = hash(ix, iy + 1, period), d = hash(ix + 1, iy + 1, period);
            return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
        };

        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                // Five octaves, each on a lattice that divides S evenly so the
                // whole stack tiles.
                let v = 0, amp = 0.5, period = 4, norm = 0;
                for (let o = 0; o < 5; o++) {
                    v += noise((x / S) * period, (y / S) * period, period) * amp;
                    norm += amp;
                    amp *= 0.5;
                    period *= 2;
                }
                v /= norm;

                // Threshold into billows, then soften the edge.
                const a = Math.max(0, Math.min(1, (v - (1 - coverage)) / softness));
                const k = (y * S + x) * 4;
                img.data[k] = 255; img.data[k + 1] = 255; img.data[k + 2] = 255;
                img.data[k + 3] = Math.round(a * a * 255);   // squared → wispier edges
            }
        }
        ctx.putImageData(img, 0, 0);

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        return tex;
    }

    static generateGrassTexture() { return this.generateUrbanGroundTexture(); }
    static generateHexTexture() { return this.generateUrbanGroundTexture(); }
    static generateRoadGridTexture() { return this.generateUrbanGroundTexture(); }
    static generateWindowTexture(c1: string, c2: string) { return this.generateBuildingTexture(c1); }
}
