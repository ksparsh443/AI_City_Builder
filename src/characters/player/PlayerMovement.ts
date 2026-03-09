import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

export class PlayerMovement {
    private speed = 15;
    private sprintSpeed = 25;
    private acceleration = 100; // Faster acceleration
    private drag = 10;
    private jumpForce = 12;
    private isGrounded = false;
    
    private currentVelocity = new THREE.Vector3();
    private moveState = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false };

    constructor(
        private body: RAPIER.RigidBody,
        private camera: THREE.Camera,
        private world: RAPIER.World
    ) {
        this.setupInput();
    }

    private setupInput() {
        window.addEventListener('keydown', (e) => {
            // Log move keys specifically
            if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'].includes(e.code)) {
                console.log("Move KeyDown:", e.code);
            }
            this.handleKey(e.code, true);
        });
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

    public update(dt: number) {
        this.checkGrounded();

        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        camDir.y = 0;
        camDir.normalize();
        const camRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), camDir);

        const isJetpack = (window as any).__RENDERER__?.jetpackActive;
        const isDriving = (window as any).__RENDERER__?.ridingCarId >= 0;
        const targetSpeed = this.moveState.sprint ? this.sprintSpeed : (isJetpack ? 40 : (isDriving ? 80 : this.speed));
        let moving = false;
        
        const inputDir = new THREE.Vector3();
        if (this.moveState.forward) { inputDir.add(camDir); moving = true; }
        if (this.moveState.backward) { inputDir.sub(camDir); moving = true; }
        if (this.moveState.left) { inputDir.sub(camRight); moving = true; }
        if (this.moveState.right) { inputDir.add(camRight); moving = true; }

        if (moving) {
            inputDir.normalize();
            const targetVel = inputDir.multiplyScalar(targetSpeed);
            this.currentVelocity.lerp(targetVel, this.acceleration * dt / targetSpeed);
        } else {
            this.currentVelocity.x -= this.currentVelocity.x * (isJetpack ? 2 : this.drag) * dt;
            this.currentVelocity.z -= this.currentVelocity.z * (isJetpack ? 2 : this.drag) * dt;
            if (Math.abs(this.currentVelocity.x) < 0.1) this.currentVelocity.x = 0;
            if (Math.abs(this.currentVelocity.z) < 0.1) this.currentVelocity.z = 0;
        }

        const currentVel = this.body.linvel();
        
        let vy = currentVel.y;
        if (this.moveState.jump) {
            if (this.isGrounded) {
                vy = this.jumpForce;
                this.moveState.jump = false;
            } else if (isJetpack) {
                vy = 12; // Continuous thrust
            }
        }

        // Apply movement velocity
        this.body.setLinvel({ x: this.currentVelocity.x, y: vy, z: this.currentVelocity.z }, true);
        
        return { isMoving: moving, isSprinting: this.moveState.sprint, velocity: this.currentVelocity };
    }
}
