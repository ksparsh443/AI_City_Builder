import type { CityState } from './state/CityState';

/**
 * Civic fleet (Phase 14).
 *
 * The garage vehicles the player drives stay exactly as they were. This adds a
 * small set of *deployed* utility vehicles that plug into the simulation, so
 * the vehicle system stops being purely cosmetic without turning into a
 * separate game. Each one maps to a single measurable effect.
 */

export interface FleetSpec {
    id: string;
    name: string;
    icon: string;
    description: string;
    effect: string;
    cost: number;
    /** Continuous energy draw in MW for the whole unit. */
    energyC: number;
    requiresTech?: string;
    /** Hard cap, so one vehicle type cannot solve the whole city. */
    max: number;
}

export const FLEET_SPECS: FleetSpec[] = [
    {
        id: 'taxi', name: 'Autonomous Taxi Fleet', icon: '🚕',
        description: 'Self-driving cabs working the whole grid.',
        effect: '+2% revenue and +18 road capacity each',
        cost: 6000, energyC: 8, max: 15, requiresTech: 'autodrive',
    },
    {
        id: 'delivery', name: 'Delivery Drone Wing', icon: '📦',
        description: 'Last-mile freight that never touches a road.',
        effect: '-14 trips/min of city traffic each',
        cost: 4500, energyC: 6, max: 15,
    },
    {
        id: 'construction', name: 'Construction Drone Swarm', icon: '🏗',
        description: 'Autonomous crews that finish what you start.',
        effect: '-6% construction time each, to a floor of 25%',
        cost: 5200, energyC: 7, max: 12, requiresTech: 'construction',
    },
    {
        id: 'emergency', name: 'Emergency Response Drones', icon: '🚑',
        description: 'First on scene, every time.',
        effect: '-5% crisis severity each, and +1% happiness',
        cost: 5800, energyC: 6, max: 12,
    },
];

export function fleetSpec(id: string): FleetSpec | undefined {
    return FLEET_SPECS.find(f => f.id === id);
}

export function fleetCount(s: CityState, id: string): number {
    return s.fleet[id] ?? 0;
}

/** Buy one unit. Returns a reason on failure. */
export function buyFleet(s: CityState, id: string): string | null {
    const spec = fleetSpec(id);
    if (!spec) return 'Unknown vehicle';
    if (spec.requiresTech && !s.unlockedTech.includes(spec.requiresTech)) {
        return `Requires ${spec.requiresTech.toUpperCase()} research`;
    }
    if (fleetCount(s, id) >= spec.max) return `Fleet is at its cap of ${spec.max}`;
    if (s.revenue < spec.cost) return `Need $${spec.cost.toLocaleString()}`;
    s.revenue -= spec.cost;
    s.fleet[id] = fleetCount(s, id) + 1;
    return null;
}

/** Sell one unit back at half price. */
export function sellFleet(s: CityState, id: string): string | null {
    if (fleetCount(s, id) <= 0) return 'None deployed';
    const spec = fleetSpec(id);
    s.fleet[id] = fleetCount(s, id) - 1;
    if (spec) s.revenue += Math.floor(spec.cost * 0.5);
    return null;
}

export interface FleetEffects {
    revenueMult: number;
    roadCapacity: number;
    trafficRelief: number;
    /** Multiplier on construction time, floored so it never hits zero. */
    buildTimeMult: number;
    /** 0..1 reduction applied to crisis severity. */
    crisisResist: number;
    happinessBonus: number;
    energyDraw: number;
}

export function fleetEffects(s: CityState): FleetEffects {
    const n = (id: string) => fleetCount(s, id);
    let energy = 0;
    for (const spec of FLEET_SPECS) energy += spec.energyC * n(spec.id);

    return {
        revenueMult: 1 + n('taxi') * 0.02,
        roadCapacity: n('taxi') * 18,
        trafficRelief: n('delivery') * 14,
        buildTimeMult: Math.max(0.25, 1 - n('construction') * 0.06),
        crisisResist: Math.min(0.6, n('emergency') * 0.05),
        happinessBonus: n('emergency') * 0.01,
        energyDraw: energy,
    };
}
