import RAPIER from '@dimforge/rapier3d-compat';

export class PhysicsWorld {
    public world!: RAPIER.World;
    public RAPIER!: typeof RAPIER;
    private static instance: PhysicsWorld;

    private constructor() {}

    public static async init() {
        if (!PhysicsWorld.instance) {
            PhysicsWorld.instance = new PhysicsWorld();
            await RAPIER.init(); 
            PhysicsWorld.instance.RAPIER = RAPIER;
            const gravity = { x: 0.0, y: -9.81, z: 0.0 }; 
            PhysicsWorld.instance.world = new RAPIER.World(gravity);
        }
        return PhysicsWorld.instance;
    }

    public static getInstance(): PhysicsWorld {
        return PhysicsWorld.instance;
    }

    public step(_dt?: number) {
        if (this.world) this.world.step();
    }
}
