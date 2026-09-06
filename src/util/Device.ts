/**
 * Device class, resolved once at load.
 *
 * Anything driven by a coarse pointer, or narrow enough that the desktop HUD
 * would swallow the viewport, is treated as mobile: it gets the on-screen
 * controls and a smaller render budget. Everything else keeps the full
 * desktop experience unchanged.
 */
const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
const isCoarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const isNarrow = Math.min(window.screen?.width ?? window.innerWidth,
                          window.screen?.height ?? window.innerHeight) <= 900;

export const IS_MOBILE = hasTouch && (isCoarse || isNarrow);

/**
 * Roughly "how many pixels can this thing push". Phones get half the
 * post-processing and instance budget; desktops are untouched.
 */
export const QUALITY = IS_MOBILE ? 'mobile' : 'desktop';
