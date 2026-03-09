import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PlayerAnimation } from '../characters/player/PlayerAnimation';

export enum NPCState { IDLE, WANDER, PATROL, INTERACT }

export class NPCBehavior {
    public state: NPCState = NPCState.IDLE;
    private timer: number = 0;
    private wanderDirection = new THREE.Vector3();
    
    constructor(
        public model: THREE.Group,
        public body: RAPIER.RigidBody,
        public animation: PlayerAnimation
    ) {}

    public update(dt: number, playerPos: THREE.Vector3) {
        const distToPlayer = this.model.position.distanceTo(playerPos);
        
        if (distToPlayer < 5) {
            this.state = NPCState.INTERACT;
        } else if (this.state === NPCState.INTERACT) {
            this.state = NPCState.IDLE;
        }

        switch(this.state) {
            case NPCState.IDLE:
                this.updateIdle(dt);
                break;
            case NPCState.WANDER:
                this.updateWander(dt);
                break;
            case NPCState.INTERACT:
                this.updateInteract(dt, playerPos);
                break;
        }

        this.animation.update(dt);
    }

    private updateIdle(dt: number) {
        this.animation.play('idle');
        this.timer -= dt;
        if (this.timer <= 0) {
            this.state = NPCState.WANDER;
            this.timer = 2 + Math.random() * 3;
            this.wanderDirection.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
        }
        this.body.setLinvel({ x: 0, y: this.body.linvel().y, z: 0 }, true);
    }

    private updateWander(dt: number) {
        this.animation.play('walk');
        this.timer -= dt;
        if (this.timer <= 0) {
            this.state = NPCState.IDLE;
            this.timer = 1 + Math.random() * 2;
        }
        
        const speed = 2;
        this.body.setLinvel({ 
            x: this.wanderDirection.x * speed, 
            y: this.body.linvel().y, 
            z: this.wanderDirection.z * speed 
        }, true);
        
        const targetRotation = Math.atan2(this.wanderDirection.x, this.wanderDirection.z);
        this.model.rotation.y = THREE.MathUtils.lerp(this.model.rotation.y, targetRotation, 5 * dt);
        
        const translation = this.body.translation();
        this.model.position.set(translation.x, translation.y - 1, translation.z);
    }

    private updateInteract(dt: number, playerPos: THREE.Vector3) {
        this.animation.play('idle');
        const dir = new THREE.Vector3().subVectors(playerPos, this.model.position);
        const targetRotation = Math.atan2(dir.x, dir.z);
        this.model.rotation.y = THREE.MathUtils.lerp(this.model.rotation.y, targetRotation, 5 * dt);
        this.body.setLinvel({ x: 0, y: this.body.linvel().y, z: 0 }, true);
    }
}
