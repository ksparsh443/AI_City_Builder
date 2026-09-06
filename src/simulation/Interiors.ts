import type { CityState } from './state/CityState';

/**
 * Interior furnishing effects (Phase 17).
 *
 * Furniture was purely decorative. It now grants small, capped, city-wide
 * bonuses, so decorating a building is worth a few minutes without ever
 * becoming the optimal way to spend an hour. The caps are deliberately low:
 * the brief is explicit that this must not become a development bottleneck or
 * a mandatory grind.
 */

export interface FurnitureSpec {
    id: string;
    label: string;
    effect: string;
    /** Per-item contribution, before the cap. */
    bonus: number;
    /** Which multiplier it feeds. */
    stat: 'token' | 'compute' | 'research' | 'revenue' | 'none';
}

/** Everything the FURNISH bar can place, and what each one is worth. */
export const FURNITURE: Record<string, FurnitureSpec> = {
    Desk:     { id: 'Desk',     label: 'Cyber Desk',    effect: '+0.5% token output',  bonus: 0.005, stat: 'token' },
    Block:    { id: 'Block',    label: 'Server Rack',   effect: '+0.6% compute',       bonus: 0.006, stat: 'compute' },
    Sofa:     { id: 'Sofa',     label: 'Meeting Sofa',  effect: '+0.4% revenue',       bonus: 0.004, stat: 'revenue' },
    Painting: { id: 'Painting', label: 'Canvas',        effect: '+0.4% research',      bonus: 0.004, stat: 'research' },
    Plant:    { id: 'Plant',    label: 'Neon Plant',    effect: 'Decorative',          bonus: 0,     stat: 'none' },
    Bed:      { id: 'Bed',      label: 'King Bed',      effect: 'Decorative',          bonus: 0,     stat: 'none' },
};

/** Hard ceiling on each stat, so furnishing can never outrun real buildings. */
const CAP = 0.15;

export interface FurnitureEffects {
    tokenMult: number;
    computeMult: number;
    researchMult: number;
    revenueMult: number;
}

export function furnitureEffects(s: CityState): FurnitureEffects {
    const placed = s.furniture ?? {};
    const sum = (stat: FurnitureSpec['stat']) => {
        let total = 0;
        for (const [id, count] of Object.entries(placed)) {
            const spec = FURNITURE[id];
            if (spec && spec.stat === stat) total += spec.bonus * count;
        }
        return 1 + Math.min(CAP, total);
    };
    return {
        tokenMult: sum('token'),
        computeMult: sum('compute'),
        researchMult: sum('research'),
        revenueMult: sum('revenue'),
    };
}

/** Record a placed item. Returns the line to show in the feed. */
export function recordFurniture(s: CityState, id: string): string {
    if (!s.furniture) s.furniture = {};
    s.furniture[id] = (s.furniture[id] ?? 0) + 1;

    const spec = FURNITURE[id];
    if (!spec || spec.stat === 'none') return `PLACED ${id.toUpperCase()}.`;

    const totals = furnitureEffects(s);
    const current = spec.stat === 'token' ? totals.tokenMult
        : spec.stat === 'compute' ? totals.computeMult
        : spec.stat === 'research' ? totals.researchMult
        : totals.revenueMult;
    const pct = ((current - 1) * 100).toFixed(1);
    const capped = current - 1 >= CAP - 1e-9;
    return `PLACED ${spec.label.toUpperCase()} — ${spec.effect}. `
         + `City total: +${pct}%${capped ? ' (at cap)' : ''}.`;
}
