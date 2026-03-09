# AI Metropolis

A AAA-style AI Ecosystem Simulator. Build and manage your own city of AI models, datasets, and compute clusters. 

## Features
- **Visuals:** Built with Three.js (PBR materials, procedural lighting, shadows, instanced rendering).
- **Architecture:** bitECS (Entity Component System) capable of handling 10,000+ entities with zero garbage collection overhead.
- **Simulation:** Real-time economy simulation of Compute, Data, Research, and Revenue.
- **UI:** Holographic Cyberpunk UI using HTML/CSS overlay.

## Project Structure
- `/src/engine` - Core game loop and engine state.
- `/src/rendering` - Three.js WebGL renderer and camera systems.
- `/src/simulation` - bitECS systems for economy and logic.
- `/src/entities` - Data components for bitECS.
- `/src/buildings` - Building configurations and types.
- `/src/ui` - DOM manipulation for game UI.

## How to Run

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Run Development Server:**
   ```bash
   npm run dev
   ```
   *If the `dev` script isn't in package.json, just run:*
   ```bash
   npx vite
   ```

3. **Build for Production:**
   ```bash
   npx vite build
   ```

## Controls
- **Left Click:** Place building (when selected from UI menu)
- **Right Click:** Cancel building placement
- **Left Click + Drag:** Rotate Camera
- **Right Click + Drag:** Pan Camera
- **Scroll Wheel:** Zoom Camera
