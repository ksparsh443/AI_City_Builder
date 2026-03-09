import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PlayerAnimation } from './PlayerAnimation';
import { PlayerMovement } from './PlayerMovement';
import { CameraMode } from '../../rendering/Renderer';

export class PlayerController {
    public model: THREE.Group;
    public body!: RAPIER.RigidBody;
    private animation: PlayerAnimation;
    private movement!: PlayerMovement;
    private camera: THREE.Camera;
    private world: RAPIER.World;
    
    // Character model height is ~3.8 units
    private capsuleHalfHeight = 1.4;
    private capsuleRadius = 0.5;
    private feetOffset = 1.9; // center to bottom

    constructor(model: THREE.Group, camera: THREE.Camera, world: RAPIER.World) {
        this.model = model;
        this.camera = camera;
        this.world = world;
        this.animation = new PlayerAnimation(this.model);
        
        this.initPhysics();
    }

    private initPhysics() {
        // Start character at a safe height
        const spawnY = 10.0; 
        
        const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(this.model.position.x, spawnY + this.feetOffset, this.model.position.z)
            .lockRotations()
            .setLinearDamping(0.5); 
        this.body = this.world.createRigidBody(bodyDesc);
        
        const colliderDesc = RAPIER.ColliderDesc.capsule(this.capsuleHalfHeight, this.capsuleRadius);
        this.world.createCollider(colliderDesc, this.body);

        this.movement = new PlayerMovement(this.body, this.camera, this.world);
    }

    public setPosition(pos: THREE.Vector3) {
        this.body.setTranslation({ x: pos.x, y: pos.y + this.feetOffset, z: pos.z }, true);
        this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }

    public update(dt: number, isFPSMode: boolean, cameraMode: CameraMode, getCameraDirection: () => THREE.Vector3) {
        // ALWAYS update physics body to mesh sync
        const trans = this.body.translation();
        this.model.position.set(trans.x, trans.y - this.feetOffset, trans.z);

        // Movement only in FPS/TPS modes
        if (!isFPSMode) {
            this.animation.play('idle');
            this.animation.update(dt);
            return;
        }

        const moveState = this.movement.update(dt);
        
        if (moveState.isMoving) {
            if (moveState.isSprinting) this.animation.play('run');
            else this.animation.play('walk');
            
            const speed = new THREE.Vector2(moveState.velocity.x, moveState.velocity.z).length();
            const time = performance.now() * (moveState.isSprinting ? 0.015 : 0.01);
            const walkCycle = Math.sin(time) * THREE.MathUtils.clamp(speed / 10, 0, 1);
            
            const lLeg = this.model.getObjectByName("left-leg");
            const rLeg = this.model.getObjectByName("right-leg");
            if(lLeg && rLeg) {
                lLeg.rotation.x = walkCycle;
                rLeg.rotation.x = -walkCycle;
            }
        } else {
            this.animation.play('idle');
            const lLeg = this.model.getObjectByName("left-leg");
            const rLeg = this.model.getObjectByName("right-leg");
            if(lLeg && rLeg) {
                lLeg.rotation.x = THREE.MathUtils.lerp(lLeg.rotation.x, 0, 10 * dt);
                rLeg.rotation.x = THREE.MathUtils.lerp(rLeg.rotation.x, 0, 10 * dt);
            }
        }

        this.animation.update(dt);

        // Update rotation
        if (cameraMode === CameraMode.ThirdPerson) {
             if (moveState.velocity.lengthSq() > 0.1) {
                 const targetRot = Math.atan2(moveState.velocity.x, moveState.velocity.z);
                 this.model.rotation.y = THREE.MathUtils.lerp(this.model.rotation.y, targetRot, 10 * dt);
             }
        } else if (cameraMode === CameraMode.FirstPerson) {
             const d = getCameraDirection();
             this.model.rotation.y = Math.atan2(d.x, d.z);
        }
    }
}
