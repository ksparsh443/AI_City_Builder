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

    static generateGrassTexture() { return this.generateUrbanGroundTexture(); }
    static generateHexTexture() { return this.generateUrbanGroundTexture(); }
    static generateRoadGridTexture() { return this.generateUrbanGroundTexture(); }
    static generateWindowTexture(c1: string, c2: string) { return this.generateBuildingTexture(c1); }
}
