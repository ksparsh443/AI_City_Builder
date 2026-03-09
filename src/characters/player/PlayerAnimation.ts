import * as THREE from 'three';

export class PlayerAnimation {
    private mixer: THREE.AnimationMixer;
    private actions: Map<string, THREE.AnimationAction> = new Map();
    private currentAction?: THREE.AnimationAction;

    constructor(model: THREE.Group) {
        this.mixer = new THREE.AnimationMixer(model);
    }

    public addAnimation(name: string, clip: THREE.AnimationClip) {
        const action = this.mixer.clipAction(clip);
        this.actions.set(name, action);
    }

    public play(name: string, duration: number = 0.2) {
        const nextAction = this.actions.get(name);
        if (!nextAction || nextAction === this.currentAction) return;

        if (this.currentAction) {
            this.currentAction.fadeOut(duration);
        }

        nextAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(duration).play();
        this.currentAction = nextAction;
    }

    public update(dt: number) {
        this.mixer.update(dt);
    }
}
