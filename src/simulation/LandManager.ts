export class LandParcel {
    constructor(
        public id: string,
        public x: number,
        public z: number,
        public width: number,
        public depth: number,
        public owner: string | null = null,
        public buildingEid: number | null = null
    ) {}

    public isOwnedBy(player: string): boolean {
        return this.owner === player;
    }

    public canBuild(): boolean {
        return this.buildingEid === null;
    }
}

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
                if (distToOrigin < 150) continue; // Don't allow building in the center square

                const id = `${Math.floor(x / this.parcelSize)}_${Math.floor(z / this.parcelSize)}`;
                this.parcels.set(id, new LandParcel(id, x + this.parcelSize/2, z + this.parcelSize/2, this.parcelSize, this.parcelSize));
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

    public removeBuilding(id: string) {
        const parcel = this.parcels.get(id);
        if (parcel) {
            parcel.buildingEid = null;
        }
    }
}
