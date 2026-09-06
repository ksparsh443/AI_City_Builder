/**
 * Analog input shared between the on-screen mobile controls and the systems
 * that consume it (player movement, camera look).
 *
 * A module singleton rather than a constructor argument, because the touch UI
 * is created before the physics player exists and must not hold a reference to
 * either the renderer or the controller.
 */
export interface TouchInputState {
    /** Strafe axis: -1 full left … +1 full right. */
    moveX: number;
    /** Drive axis: -1 full back … +1 full forward. */
    moveY: number;
    /** Look delta accumulated since the last frame consumed it, in pixels. */
    lookX: number;
    lookY: number;
    /** True while the stick is pushed past the sprint threshold. */
    sprint: boolean;
    /** True while the stick is engaged at all. */
    active: boolean;
}

export const touchInput: TouchInputState = {
    moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, active: false,
};

/** Read and clear the accumulated look delta. Call once per rendered frame. */
export function takeLookDelta(): { x: number; y: number } {
    const delta = { x: touchInput.lookX, y: touchInput.lookY };
    touchInput.lookX = 0;
    touchInput.lookY = 0;
    return delta;
}

/** Drop all held input — used when a modal opens or the player dies. */
export function resetTouchInput() {
    touchInput.moveX = 0; touchInput.moveY = 0;
    touchInput.lookX = 0; touchInput.lookY = 0;
    touchInput.sprint = false; touchInput.active = false;
}
