## Player Movement Realism Upgrade

Replace the current static or vehicle-style player control (where the player appears to sit in a plane or does not move naturally) with a proper grounded character controller.

The player must feel like a real person walking in the world similar to sandbox exploration games.

Requirements:

* Player walks on terrain using realistic movement
* Proper gravity and grounded detection
* Jump system
* Collision with terrain, buildings, and objects
* Smooth acceleration and deceleration
* Camera-relative movement

Controls:

* W A S D → movement
* Space → jump
* Shift → sprint
* Mouse movement → camera look
* V → toggle first person / third person

Movement must feel smooth and responsive like Minecraft or modern open world games.

Implement:

* capsule collider for player
* grounded check
* slope handling
* step climbing
* movement smoothing

Libraries already allowed:

three
three-stdlib
@dimforge/rapier3d

Player Architecture

Create a proper character system.

Suggested structure:

/characters
/player
playerController.js
playerMovement.js
playerAnimation.js

The player must integrate with the existing physics world and scene update loop.

---

## Camera System Upgrade

Improve the camera system so exploration feels natural.

Features:

* third person follow camera
* optional first person view
* smooth camera lag
* collision avoidance (camera cannot pass through buildings)
* zoom in and zoom out with mouse wheel
* dynamic distance from player

Camera behavior:

* follow player position
* smooth interpolation
* rotate around player with mouse

---

## Land Ownership System

Introduce a land management mechanic.

The world should be divided into grid-based parcels.

Each parcel contains:

* land ID
* ownership state
* building capacity
* placed structures

Player can:

* purchase land
* claim ownership
* build only on owned parcels

Unowned land cannot be modified.

Land purchase should deduct currency from the player's funds.

---

## Building Placement System

Allow the player to construct buildings directly in the world.

Features:

* select building type from UI
* preview building before placement
* ghost placement model
* snap buildings to grid
* confirm placement with click
* prevent overlap with other structures

Buildings must integrate with the existing AI economy simulation.

Supported structures:

* Data Warehouse
* GPU Compute Zone
* University
* Commercial Office
* Skyscraper

---

## Building Scaling and Upgrades

Allow buildings to evolve and scale.

Examples:

Commercial Office → Corporate Tower
GPU Zone → AI Compute Cluster
Data Warehouse → Hyper Data Center

Scaling should increase:

* token generation
* compute output
* maintenance cost
* research production

Upgrades should not require new land space.

---

## NPC City Life

Add ambient NPC citizens to make the city feel alive.

NPC behaviors:

* walking along sidewalks
* idle near buildings
* small random movement patterns
* avoid collisions with player

NPCs should use lightweight AI to maintain performance.

Use an NPC manager system to spawn and control them.

---

## Gameplay Loop

The game should follow a simple loop:

1 Player explores the world
2 Player purchases land
3 Player constructs AI infrastructure
4 Buildings generate tokens and resources
5 The AI economy simulation updates income
6 Player reinvests profits to expand the city

The player should feel like an **architect walking inside their own AI metropolis**.

---

## Performance Requirements

Maintain stable 60 FPS.

Use:

* InstancedMesh for repeated buildings
* frustum culling
* LOD models
* optimized physics calculations
* NPC updates only when near player

---

## Final Goal

The player should feel physically present in the world.

They must be able to:

* walk naturally in the city
* zoom camera smoothly
* interact with NPCs
* buy land
* build structures
* scale infrastructure
* grow a functioning AI metropolis economy

Do not overwrite existing systems.
All new mechanics must extend the current architecture cleanly.
