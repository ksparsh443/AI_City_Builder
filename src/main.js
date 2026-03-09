"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const GameEngine_1 = require("./engine/GameEngine");
window.addEventListener('DOMContentLoaded', () => {
    const engine = new GameEngine_1.GameEngine();
    engine.start();
    // Add some ambient CSS effects
    document.body.style.backgroundImage = 'radial-gradient(circle at 50% 50%, #050510 0%, #000000 100%)';
});
//# sourceMappingURL=main.js.map