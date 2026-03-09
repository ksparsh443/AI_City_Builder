"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vite_1 = require("vite");
exports.default = (0, vite_1.defineConfig)({
    server: {
        port: 3000,
        open: true
    },
    build: {
        target: 'esnext'
    }
});
//# sourceMappingURL=vite.config.js.map