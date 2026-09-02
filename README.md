# AI Metropolis

An open-world AI ecosystem simulator set in a Vice City-styled island metropolis. Build a city of AI models, datasets and compute clusters — then fly over it in a cape.

## The world

The map is a square island under a permanent sunset. Working outward from the centre:

| Band | Distance from centre | What's there |
|------|----------------------|--------------|
| City | 0 – 2,300 | Street grid, buildings, traffic, crowds |
| Beach | 2,300 – 2,620 | Palms, loungers, umbrellas, art-deco hotels, two piers |
| Bay | 2,620 – 6,300 | Open water with a live wave surface and a boat fleet |
| Mountains | 6,300 – 12,000 | Ridged, snow-capped range rising out of the sea |

Every one of those numbers lives in `src/world/WorldConfig.ts`. The terrain mesh, the physics colliders, the radar and the world map all sample the **same** height field, so they cannot drift out of sync.

**You start on the seafront promenade**, facing out to sea with the city at your back — the beach is a few steps ahead and the mountains are on the horizon. To get anywhere else fast: open the map with `M`, click a destination, press `Enter`.

## Features
- **Island terrain** — procedural beaches, sea floor and a snow-capped mountain range, with matching Rapier trimesh colliders. The peaks are climbable.
- **Live water** — a sum-of-sines wave surface with CPU-side buoyancy, a surf line, underwater fog and swimming.
- **Boats** — five hulls (speedboat, jetski, yacht, trawler, coastguard interceptor) plus a wandering NPC fleet. Board any of them; they pitch and roll on the real swell.
- **Superpowers** — flight, sonic dash, kinetic beam, shockwave punch, ground pound and an invulnerability shield, sharing one energy pool.
- **Costumed NPCs** — ten named heroes and villains who patrol, hunt each other, duel in mid-air, terrorise the crowd, and respawn.
- **Characters** — an articulated player model with swinging arms, a swaying cape, six hero suits and nine gear options.
- **Aiming** — aim-down-sights with FOV zoom and reduced sensitivity, per-weapon spread and recoil, a reticle that blooms and colours by target type, target names, hit markers, kill markers and floating damage numbers. The third-person camera orbits by pitch, so you can actually aim up at a flying hero.
- **World map** — pan, zoom, waypoints and fast travel, over a raster of the actual terrain.
- **Weather** — five states (clear, fair, overcast, rain, storm) that blend continuously and drift on their own through plausible transitions. Two parallax cloud sheets scroll on the wind; rain leans into it; storms bring double-strobe lightning. Fog, sun strength, sky turbidity, sea state and wet-road reflectivity are all driven from the one blended preset.
- **Distant skyline** — a mainland city on the far shore across the bay, clustered into districts with a downtown height falloff and seated on the terrain.
- **Visuals:** Three.js with PBR materials, bloom, a day/night cycle and instanced rendering.
- **Architecture:** bitECS, handling 10,000+ entities with no per-frame garbage.
- **Simulation:** Real-time economy of Compute, Data, Research and Revenue.

## Project Structure
- `/src/world` - Island layout, noise and the shared terrain height field.
- `/src/engine` - Core game loop and engine state.
- `/src/rendering` - Three.js renderer, terrain, water and all geometry builders.
- `/src/simulation` - bitECS economy plus the boat and hero systems.
- `/src/characters` - Player controller, movement modes and the superpower set.
- `/src/entities` - Data components for bitECS.
- `/src/buildings` - Building configurations and types.
- `/src/ui` - DOM overlay, phone and world map.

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

**On foot**

| Key | Action |
|-----|--------|
| `W A S D` | Move · `Shift` sprint · `Space` jump |
| Mouse | Look (click the canvas to lock, or right-drag) |
| **Right mouse** | **Aim down sights** — zooms in, steadies the aim, tightens the cone |
| **Hold left mouse** | **Auto-fire** (SMG; the rest are semi-auto) |
| `V` | Camera: third person / first person / overhead |
| `E` | Buy the land parcel you are standing on |
| `H` | Enter / exit a building |
| `1`–`5` | Pistol · SMG · Plasma · Rocket · Fists |
| Click | Fire weapon, or place a building |
| `Q` | Melee |

Every weapon has its own spread, recoil and rate of fire. The reticle blooms as
you fire and tightens as you settle; it turns **amber** on a civilian or vehicle,
**blue** on a hero and **red** on a villain, and names whatever you are pointing
at. Hits flash a marker and pop a damage number. Recoil is layered on top of your
own aim, so it always recovers to exactly where you were pointing.

**Superpowers** (one shared energy bar; it refills whenever you are not flying)

| Key | Power |
|-----|-------|
| `X` | Flight — `Space` climbs, `Ctrl` descends, `Shift` afterburner |
| `Z` | Sonic dash |
| `Y` | Kinetic eye beam |
| `U` | Shockwave punch — hurls cars |
| `N` | Ground pound (airborne only) |
| `I` | Aegis shield — 8 seconds invulnerable |

**Vehicles and water**

| Key | Action |
|-----|--------|
| `F` | Enter / exit car |
| `B` | Board / leave the nearest boat (`Shift` boosts) |
| `G` / `J` | Jet / jetpack |
| — | Walk into the sea to swim; `Space` surfaces |

**World**

| Key | Action |
|-----|--------|
| `M` | World map — drag to pan, scroll to zoom, click to set a waypoint, right-click to clear |
| `Enter` | Fast travel to your waypoint (or the map's TRAVEL button) |
| `P` | Phone |
| `R` / `T` | Radio on-off / next station |
| `O` / `L` | Cycle weather / advance time |
| `K` | Vice sunset grade (on by default) |
| `C` | Help overlay |

**Overhead camera:** left-drag rotates, right-drag pans, scroll zooms.


