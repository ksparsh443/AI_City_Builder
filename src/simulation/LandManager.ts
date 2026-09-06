import { NeuralLandmarks } from '../buildings/BuildingTypes';

export class LandParcel {
    constructor(
        public id: string,
        public x: number,
        public z: number,
        public width: number,
        public depth: number,
        public owner: string | null = null,
        public buildingEid: number | null = null,
        public price: number = 5000
    ) {}

    public isOwnedBy(player: string): boolean {
        return this.owner === player;
    }

    public canBuild(): boolean {
        return this.buildingEid === null;
    }
}

/** Block cells occupied by a landmark, keyed the same way as the parcel map. */
const LANDMARK_CELLS = new Set(
    NeuralLandmarks.map(l => `${Math.floor(l.pos.x / 125)}_${Math.floor(l.pos.z / 125)}`));

export class LandManager {
    private parcels: Map<string, LandParcel> = new Map();
    private parcelSize = 125; // Matching the city grid size

    constructor() {
        this.generateParcels(5000); // Generate parcels for the city
    }

    private generateParcels(range: number) {
        for (let x = -range; x < range; x += this.parcelSize) {
            for (let z = -range; z < range; z += this.parcelSize) {
                const distToOrigin = Math.sqrt(x*x + z*z);
                if (distToOrigin < 150) continue; // Reserve center square for player home

                // Blocks already occupied by a NeuralLandmark are not for sale.
                // GameEngine snaps landmarks to block centres, so without this
                // you could buy the plot a landmark stands on and build a
                // second tower straight through it.
                const cellKey = `${Math.floor(x / this.parcelSize)}_${Math.floor(z / this.parcelSize)}`;
                if (LANDMARK_CELLS.has(cellKey)) continue;

                // Prices scale with distance: near center is premium, edges are cheap
                // Range: $8,000 (near center, ~200m) to $800 (far edge, ~5000m)
                const basePrice = 8000;
                const price = Math.max(500, Math.floor(basePrice / (1 + distToOrigin / 500)));
                const roundedPrice = Math.round(price / 100) * 100;

                const id = `${Math.floor(x / this.parcelSize)}_${Math.floor(z / this.parcelSize)}`;
                this.parcels.set(id, new LandParcel(id, x + this.parcelSize/2, z + this.parcelSize/2, this.parcelSize, this.parcelSize, null, null, roundedPrice));
            }
        }
    }

    public getOwnedParcels(player: string): LandParcel[] {
        return Array.from(this.parcels.values()).filter(p => p.owner === player);
    }

    public getParcelAt(x: number, z: number): LandParcel | undefined {
        // Adjust for block center coordinates
        const cellX = Math.floor(x / this.parcelSize);
        const cellZ = Math.floor(z / this.parcelSize);
        return this.parcels.get(`${cellX}_${cellZ}`);
    }

    public purchaseParcel(id: string, player: string, cost: number, currentFunds: number): boolean {
        const parcel = this.parcels.get(id);
        if (!parcel || parcel.owner) return false;
        
        if (currentFunds >= cost) {
            parcel.owner = player;
            return true;
        }
        return false;
    }

    public placeBuilding(id: string, eid: number) {
        const parcel = this.parcels.get(id);
        if (parcel) {
            parcel.buildingEid = eid;
        }
    }

    /**
     * Set ownership directly, bypassing the funds check.
     *
     * Only the save system uses this: on load the parcels were already paid
     * for, and charging for them again would bankrupt the restored city.
     */
    public forceOwn(id: string, owner: string) {
        const parcel = this.parcels.get(id);
        if (parcel) parcel.owner = owner;
    }

    public removeBuilding(id: string) {
        const parcel = this.parcels.get(id);
        if (parcel) {
            parcel.buildingEid = null;
        }
    }
}
