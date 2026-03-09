import { GameEngine } from './engine/GameEngine';

function showError(msg: string) {
    const log = document.getElementById('debug-log');
    if (log) {
        log.style.display = 'block';
        log.innerHTML += `<div style="padding: 10px; margin-top: 5px; border: 1px solid #ff0000; background: rgba(255,0,0,0.1); color: #fff;">[FATAL ERROR] ${msg}</div>`;
    }
    console.error(msg);
}

let engine: GameEngine | null = null;

function boot() {
    try {
        if (engine) engine.destroy();
        engine = new GameEngine();
        engine.start();
    } catch (err: any) {
        showError(`${err.message}\n${err.stack || ''}`);
    }
}

window.addEventListener('error', (event) => {
    showError(`${event.message} at ${event.filename}:${event.lineno}`);
});

// START INSTANTLY
if (document.readyState === 'complete') {
    boot();
} else {
    window.addEventListener('load', boot);
}

// VITE HMR
if ((import.meta as any).hot) {
    (import.meta as any).hot.dispose(() => {
        if (engine) engine.destroy();
    });
}
