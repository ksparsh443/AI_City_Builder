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
        
        const speed = new THREE.Vector2(moveState.velocity.x, moveState.velocity.z).length();
        if (moveState.isMoving) {
            this.animation.play(moveState.isSprinting ? 'run' : 'walk');
            const time = performance.now() * (moveState.isSprinting ? 0.015 : 0.01);
            const walkCycle = Math.sin(time) * THREE.MathUtils.clamp(speed / 10, 0, 1);
            this.poseLimbs(walkCycle, dt, false);
        } else {
            this.animation.play('idle');
            this.poseLimbs(0, dt, true);
        }

        this.animation.update(dt);
        this.swayCape(speed, dt);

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

    /**
     * Swing the limb pivots built by CharacterBuilder. Arms counter-swing
     * against the legs, which is what makes a walk read as a walk.
     * `settle` eases everything back to the neutral pose when standing still.
     */
    private poseLimbs(cycle: number, dt: number, settle: boolean) {
        const lLeg = this.model.getObjectByName('left-leg');
        const rLeg = this.model.getObjectByName('right-leg');
        const lArm = this.model.getObjectByName('left-arm');
        const rArm = this.model.getObjectByName('right-arm');

        if (settle) {
            [lLeg, rLeg, lArm, rArm].forEach(part => {
                if (part) part.rotation.x = THREE.MathUtils.lerp(part.rotation.x, 0, 10 * dt);
            });
            return;
        }

        if (lLeg) lLeg.rotation.x = cycle;
        if (rLeg) rLeg.rotation.x = -cycle;
        // Arms swing opposite their same-side leg, at a slightly shorter throw.
        if (lArm) lArm.rotation.x = -cycle * 0.75;
        if (rArm) rArm.rotation.x = cycle * 0.75;
    }

    /** Trail the cape backwards as speed rises, with a slow idle drift. */
    private swayCape(speed: number, dt: number) {
        const cape = this.model.getObjectByName('cape');
        if (!cape) return;
        const lift = THREE.MathUtils.clamp(speed / 22, 0, 1);
        const target = 0.12 + lift * 1.15;
        cape.rotation.x = THREE.MathUtils.lerp(cape.rotation.x, target, 5 * dt);
        cape.rotation.z = Math.sin(performance.now() * 0.003) * 0.06 * (0.3 + lift);
    }
}
