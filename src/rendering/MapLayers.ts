import { EconomyNode, Renderable } from '../entities/Components';
import { BuildingConfigs, BuildingType } from '../buildings/BuildingTypes';

/**
 * Strategic map layers (Phase 13).
 *
 * The map used to paint every building by its type colour, which told the
 * player what they had built but nothing about how it was performing. Each
 * layer here re-colours the same footprints by one dimension of the simulation,
 * so "where is my power going" and "which district is starved of jobs" become
 * questions the map can answer.
 */

export type MapLayer =
    | 'normal' | 'population' | 'economy' | 'energy'
    | 'traffic' | 'ai' | 'landvalue' | 'environment';

export const MAP_LAYERS: { id: MapLayer; label: string; legend: string }[] = [
    { id: 'normal',      label: 'NORMAL',      legend: 'Building type' },
    { id: 'population',  label: 'POPULATION',  legend: 'Green = housing · blue = workplaces · grey = neither' },
    { id: 'economy',     label: 'ECONOMY',     legend: 'Gold = earning · red = pure cost' },
    { id: 'energy',      label: 'ENERGY',      legend: 'Blue = generating · orange to red = drawing' },
    { id: 'traffic',     label: 'TRAFFIC',     legend: 'Red = trip generator · green = relieves congestion' },
    { id: 'ai',          label: 'AI INFRA',    legend: 'Cyan = data · amber = compute · violet = models · lime = agents' },
    { id: 'landvalue',   label: 'LAND VALUE',  legend: 'Brighter = higher capital value' },
    { id: 'environment', label: 'ENVIRONMENT', legend: 'Green = clean · brown = emitting' },
];

/** Interpolate between two hex colours. `t` is clamped to 0..1. */
function mix(a: string, b: string, t: number): string {
    const k = Math.max(0, Math.min(1, t));
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = Math.round((pa >> 16) + ((pb >> 16) - (pa >> 16)) * k);
    const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * k);
    const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * k);
    return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, '0')}`;
}

/** Everything a layer has nothing to say about is drawn in this neutral grey. */
const INERT = '#3a4048';

/**
 * Colour one building for a layer.
 *
 * `typeColour` is the renderer's existing per-type palette, used unchanged by
 * the 'normal' layer so the default map looks exactly as it did.
 */
export function colourFor(layer: MapLayer, eid: number, typeColour: string): string {
    if (layer === 'normal') return typeColour;

    const type = Renderable.type[eid] as BuildingType;
    const config = BuildingConfigs[type];

    switch (layer) {
        case 'population': {
            const homes = EconomyNode.housing[eid];
            const jobs = EconomyNode.jobs[eid];
            if (homes <= 0 && jobs <= 0) return INERT;
            if (homes > jobs) return mix('#2f6b45', '#7dffb0', Math.min(1, homes / 4000));
            return mix('#26506b', '#6fd4ff', Math.min(1, jobs / 2000));
        }

        case 'economy': {
            const earns = EconomyNode.tokenProducer[eid];
            const costs = EconomyNode.maintenanceCost[eid];
            if (earns <= 0 && costs <= 0) return INERT;
            if (earns <= 0) return mix('#6b2b22', '#ff5a3c', Math.min(1, costs / 800));
            return mix('#6b5a1e', '#ffe066', Math.min(1, earns / 20000));
        }

        case 'energy': {
            const gen = EconomyNode.energyProducer[eid];
            const draw = EconomyNode.energyConsumer[eid];
            if (gen > 0) return mix('#2a6fa8', '#7fe8ff', Math.min(1, gen / 1500));
            if (draw <= 0) return INERT;
            return mix('#8a5a1e', '#ff3b2f', Math.min(1, draw / 600));
        }

        case 'traffic': {
            // Transit hubs carry a negative trip count — they take cars off.
            const trips = EconomyNode.traffic[eid];
            if (trips < 0) return mix('#2f6b45', '#7dffb0', Math.min(1, -trips / 200));
            if (trips <= 0) return INERT;
            return mix('#6b5a1e', '#ff4d3d', Math.min(1, trips / 150));
        }

        case 'ai': {
            if (EconomyNode.dataProducer[eid] > 0) return '#00e5ff';
            if (EconomyNode.computeProducer[eid] > 0) return '#ffaa00';
            if (EconomyNode.tokenProducer[eid] > 0) return '#c56cff';
            if (EconomyNode.agentSlots[eid] > 0) return '#badc58';
            if (EconomyNode.researchProducer[eid] > 0) return '#00ff88';
            return INERT;
        }

        case 'landvalue': {
            // Capital value is proxied by build cost times level, which is the
            // only per-building wealth figure the simulation actually tracks.
            const level = Math.max(1, EconomyNode.level[eid]);
            const value = (config?.cost ?? 0) * level;
            if (value <= 0) return INERT;
            return mix('#2b2f52', '#c9b6ff', Math.min(1, value / 60000));
        }

        case 'environment': {
            const gen = EconomyNode.energyProducer[eid];
            if (gen > 0) {
                return EconomyNode.isRenewable[eid] === 1
                    ? mix('#2f6b45', '#6dffb8', Math.min(1, gen / 1200))
                    : mix('#6b4a22', '#c98b3a', Math.min(1, gen / 1200));
            }
            const draw = EconomyNode.energyConsumer[eid];
            if (draw <= 0) return INERT;
            return mix('#4a4a3a', '#a08a5a', Math.min(1, draw / 500));
        }

        default:
            return typeColour;
    }
}
