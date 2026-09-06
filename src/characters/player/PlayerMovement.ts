import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { touchInput } from '../../ui/TouchInput';

/**
 * Movement modes the player can be in. Only one applies per frame, and they are
 * checked in priority order: boat pins you to the deck, a dash overrides
 * everything, then flight, then swimming, then ordinary ground movement.
 */
type MoveMode = 'boat' | 'dash' | 'flight' | 'swim' | 'ground';

export class PlayerMovement {
    private speed = 15;
    private sprintSpeed = 25;
    private acceleration = 100; // Faster acceleration
    private drag = 10;
    private jumpForce = 12;
    private flightSpeed = 58;
    private swimSpeed = 13;
    private isGrounded = false;

    private currentVelocity = new THREE.Vector3();
    private moveState = {
        forward: false, backward: false, left: false, right: false,
        jump: false, sprint: false, down: false,
    };

    constructor(
        private body: RAPIER.RigidBody,
        private camera: THREE.Camera,
        private world: RAPIER.World
    ) {
        this.setupInput();
    }

    private setupInput() {
        window.addEventListener('keydown', (e) => this.handleKey(e.code, true));
        window.addEventListener('keyup', (e) => this.handleKey(e.code, false));
    }

    private handleKey(code: string, isDown: boolean) {
        switch(code) {
            case 'KeyW': this.moveState.forward = isDown; break;
            case 'KeyS': this.moveState.backward = isDown; break;
            case 'KeyA': this.moveState.left = isDown; break;
            case 'KeyD': this.moveState.right = isDown; break;
            case 'Space': this.moveState.jump = isDown; break;
            case 'ShiftLeft': this.moveState.sprint = isDown; break;
            case 'ControlLeft': this.moveState.down = isDown; break;
        }
    }

    private checkGrounded() {
        const trans = this.body.translation();
        const ray = new RAPIER.Ray({ x: trans.x, y: trans.y, z: trans.z }, { x: 0, y: -1, z: 0 });
        const maxToi = 2.1;
        const solid = true;
        const hit = this.world.castRay(ray, maxToi, solid);
        this.isGrounded = hit !== null;
    }

    /** Decide which movement model applies this frame. */
    private resolveMode(renderer: any): MoveMode {
        if (renderer?.ridingBoatId >= 0) return 'boat';
        if (renderer?.powers?.dashTimer > 0) return 'dash';
        if (renderer?.powers?.isFlying) return 'flight';
        if (renderer?.isSwimming) return 'swim';
        return 'ground';
    }

    public update(dt: number) {
        const renderer = (window as any).__RENDERER__;
        const mode = this.resolveMode(renderer);

        // Aboard a boat the renderer pins the body to the deck each frame, so
        // this controller must not fight it for control of the velocity.
        if (mode === 'boat') {
            this.currentVelocity.set(0, 0, 0);
            return { isMoving: false, isSprinting: false, velocity: this.currentVelocity };
        }

        this.checkGrounded();

        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        camDir.y = 0;
        camDir.normalize();
        // right = forward x up. Crossing the other way round pointed this
        // vector at the player's LEFT, which is why A strafed right and D
        // strafed left in every mode that uses it.
        const camRight = new THREE.Vector3().crossVectors(camDir, new THREE.Vector3(0, 1, 0));

        // A dash overrides input entirely for its short duration.
        if (mode === 'dash') {
            const dir: THREE.Vector3 = renderer.powers.dashDir;
            const burst = dir.clone().multiplyScalar(165);
            this.body.setLinvel({ x: burst.x, y: burst.y * 0.5, z: burst.z }, true);
            this.currentVelocity.set(burst.x, 0, burst.z);
            return { isMoving: true, isSprinting: true, velocity: this.currentVelocity };
        }

        const isJetpack = renderer?.jetpackActive;
        const isDriving = renderer?.ridingCarId >= 0;
        const targetSpeed =
            mode === 'flight' ? ((this.moveState.sprint || touchInput.sprint) ? this.flightSpeed * 1.6 : this.flightSpeed)
            : mode === 'swim' ? this.swimSpeed
            : (this.moveState.sprint || touchInput.sprint) ? this.sprintSpeed
            : isJetpack ? 40
            : isDriving ? 80
            : this.speed;

        let moving = false;
        const inputDir = new THREE.Vector3();
        if (this.moveState.forward) { inputDir.add(camDir); moving = true; }
        if (this.moveState.backward) { inputDir.sub(camDir); moving = true; }
        if (this.moveState.left) { inputDir.sub(camRight); moving = true; }
        if (this.moveState.right) { inputDir.add(camRight); moving = true; }

        // The touch stick is analog, so it contributes a scaled vector rather
        // than a unit step, and its magnitude also sets the speed.
        let analog = 1;
        if (touchInput.active) {
            inputDir.addScaledVector(camDir, touchInput.moveY);
            inputDir.addScaledVector(camRight, touchInput.moveX);
            analog = Math.min(1, Math.hypot(touchInput.moveX, touchInput.moveY));
            if (analog > 0.05) moving = true;
        }

        if (moving) {
            inputDir.normalize();
            const targetVel = inputDir.multiplyScalar(targetSpeed * analog);
            this.currentVelocity.lerp(targetVel, this.acceleration * dt / targetSpeed);
        } else {
            // Flight and water both coast much longer than running does.
            const damping = mode === 'flight' ? 1.4 : mode === 'swim' ? 3 : isJetpack ? 2 : this.drag;
            this.currentVelocity.x -= this.currentVelocity.x * damping * dt;
            this.currentVelocity.z -= this.currentVelocity.z * damping * dt;
            if (Math.abs(this.currentVelocity.x) < 0.1) this.currentVelocity.x = 0;
            if (Math.abs(this.currentVelocity.z) < 0.1) this.currentVelocity.z = 0;
        }

        const vy = this.verticalVelocity(mode, renderer, isJetpack);
        this.body.setLinvel({ x: this.currentVelocity.x, y: vy, z: this.currentVelocity.z }, true);

        return {
            isMoving: moving,
            isSprinting: this.moveState.sprint || touchInput.sprint,
            velocity: this.currentVelocity,
        };
    }

    /** Vertical component, which is where the movement modes really differ. */
    private verticalVelocity(mode: MoveMode, renderer: any, isJetpack: boolean): number {
        const current = this.body.linvel().y;

        if (mode === 'flight') {
            // Free vertical control, and no gravity bleed — hold altitude when
            // neither ascend nor descend is held.
            if (this.moveState.jump) return 34;
            if (this.moveState.down) return -34;
            return current * 0.75;
        }

        if (mode === 'swim') {
            // Buoyancy pulls the swimmer back to the surface; Space leaps out.
            const surface = renderer?.swimSurfaceY ?? 0;
            const depth = surface - this.body.translation().y - 1.2;
            if (this.moveState.jump && depth < 0.6) return 13;
            return THREE.MathUtils.clamp(depth * 3.4, -7, 9);
        }

        if (this.moveState.jump) {
            if (this.isGrounded) {
                this.moveState.jump = false;
                return this.jumpForce;
            }
            if (isJetpack) return 12; // Continuous thrust
        }
        return current;
    }
}
