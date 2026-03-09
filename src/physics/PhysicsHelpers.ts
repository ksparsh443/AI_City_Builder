import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

export class PhysicsHelpers {
    public static syncMeshWithBody(mesh: THREE.Object3D, body: RAPIER.RigidBody) {
        const translation = body.translation();
        const rotation = body.rotation();
        mesh.position.set(translation.x, translation.y, translation.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    }

    public static createBoxCollider(world: RAPIER.World, width: number, height: number, depth: number, position: THREE.Vector3, isStatic: boolean = false) {
        const RAPIER_MOD = (globalThis as any).RAPIER || require('@dimforge/rapier3d-compat');
        const bodyDesc = isStatic ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic();
        bodyDesc.setTranslation(position.x, position.y, position.z);
        const body = world.createRigidBody(bodyDesc);
        const colliderDesc = RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2);
        world.createCollider(colliderDesc, body);
        return body;
    }
}
