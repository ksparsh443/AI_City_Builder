import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { NPCBehavior } from './NPCBehavior';
import { PlayerAnimation } from '../characters/player/PlayerAnimation';
import { PhysicsHelpers } from '../physics/PhysicsHelpers';

export class NPCManager {
    private npcs: NPCBehavior[] = [];
    
    constructor(
        private scene: THREE.Scene,
        private world: RAPIER.World
    ) {}

    public spawnNPC(model: THREE.Group, position: THREE.Vector3) {
        const body = PhysicsHelpers.createBoxCollider(this.world, 1, 2, 1, position);
        const animation = new PlayerAnimation(model);
        // Assuming we have animations loaded... usually they come from the GLTF
        // This is a placeholder for where we'd add them
        
        const npc = new NPCBehavior(model, body, animation);
        this.npcs.push(npc);
        this.scene.add(model);
        return npc;
    }

    public update(dt: number, playerPos: THREE.Vector3) {
        this.npcs.forEach(npc => npc.update(dt, playerPos));
    }
}
