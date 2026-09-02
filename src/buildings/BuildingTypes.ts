export enum BuildingType {
    Empty = 0,
    DataCenter = 1,
    GPUCluster = 2,
    ResearchLab = 3,
    SmallModel = 4,
    MediumModel = 5,
    LLMTower = 6,
    VLMVilla = 7,
    InferenceFactory = 8,
    AgentHub = 9,
    SingularityNexus = 10,
    GunStore = 11,
    Landmark = 12
}

export interface BuildingConfig {
    name: string;
    cost: number;
    maintenance: number;
    dataP: number;
    dataC: number;
    compP: number;
    compC: number;
    resP: number;
    tokensP: number;
    tokensC: number;
    color: number;
    description: string;
    isMoneyMaker: boolean;
    heightScale?: number; // For benchmark alignment
}

export const BuildingConfigs: Record<number, BuildingConfig> = {
    [BuildingType.DataCenter]: {
        name: "Data Warehouse",
        description: "Produces raw data. Foundation of AI training.",
        cost: 600, maintenance: 12, dataP: 40, dataC: 0, compP: 0, compC: 10, resP: 0, tokensP: 0, tokensC: 5, color: 0x00ffff, isMoneyMaker: false
    },
    [BuildingType.GPUCluster]: {
        name: "GPU Power Grid",
        description: "Industrial compute output. High energy demand.",
        cost: 1500, maintenance: 80, dataP: 0, dataC: 10, compP: 250, compC: 0, resP: 0, tokensP: 0, tokensC: 50, color: 0xffaa00, isMoneyMaker: false
    },
    [BuildingType.ResearchLab]: {
        name: "AI University",
        description: "Academics researching new tech. Generates Research.",
        cost: 2500, maintenance: 150, dataP: 0, dataC: 20, compP: 0, compC: 40, resP: 25, tokensP: 0, tokensC: 100, color: 0x00ff00, isMoneyMaker: false
    },
    [BuildingType.SmallModel]: {
        name: "Edge AI Office",
        description: "Standard model. Reliable but low profit.",
        cost: 450, maintenance: 25, dataP: 0, dataC: 5, compP: 0, compC: 15, resP: 2, tokensP: 500, tokensC: 0, color: 0x8888ff, isMoneyMaker: true
    },
    [BuildingType.LLMTower]: {
        name: "Core LLM Tower",
        description: "The crown jewel. Massive revenue potential.",
        cost: 12000, maintenance: 800, dataP: 0, dataC: 150, compP: 0, compC: 600, resP: 20, tokensP: 8000, tokensC: 0, color: 0xff00ff, isMoneyMaker: true
    },
    [BuildingType.VLMVilla]: {
        name: "Multimodal Villa",
        description: "VLM systems producing high-value media tokens.",
        cost: 5000, maintenance: 300, dataP: 0, dataC: 80, compP: 0, compC: 200, resP: 15, tokensP: 3500, tokensC: 0, color: 0xe056fd, isMoneyMaker: true
    },
    [BuildingType.InferenceFactory]: {
        name: "Inference Factory",
        description: "Mass-production of mid-tier AI tokens.",
        cost: 3500, maintenance: 200, dataP: 0, dataC: 40, compP: 0, compC: 120, resP: 5, tokensP: 2000, tokensC: 0, color: 0x686de0, isMoneyMaker: true
    },
    [BuildingType.AgentHub]: {
        name: "Agent Command",
        description: "Autonomous agents that boost city efficiency.",
        cost: 4000, maintenance: 400, dataP: 5, dataC: 0, compP: 0, compC: 100, resP: 10, tokensP: 0, tokensC: 500, color: 0xbadc58, isMoneyMaker: false
    },
    [BuildingType.SingularityNexus]: {
        name: "Singularity Nexus",
        description: "A monument to the infinite. Generates massive wealth.",
        cost: 50000, maintenance: 2000, dataP: 0, dataC: 500, compP: 0, compC: 2000, resP: 100, tokensP: 50000, tokensC: 0, color: 0xffffff, isMoneyMaker: true
    },
    [BuildingType.MediumModel]: {
        name: "Mid-Tier Model Hub",
        description: "Medium-scale AI model. Good balance of cost and output.",
        cost: 2200, maintenance: 120, dataP: 0, dataC: 25, compP: 0, compC: 80, resP: 8, tokensP: 2500, tokensC: 0, color: 0xaa44ff, isMoneyMaker: true
    },
    [BuildingType.GunStore]: {
        name: "Ammu-Nation Node",
        description: "Tactical armament terminal. Unlocks heavy weaponry.",
        cost: 2000, maintenance: 50, dataP: 0, dataC: 10, compP: 0, compC: 20, resP: 0, tokensP: 0, tokensC: 50, color: 0xff3333, isMoneyMaker: false
    },
    [BuildingType.Landmark]: {
        name: "Neural Landmark",
        description: "Pre-existing industry titan. Boosts local compute.",
        cost: 0, maintenance: 0, dataP: 10, dataC: 0, compP: 10, compC: 0, resP: 5, tokensP: 0, tokensC: 0, color: 0xf1c40f, isMoneyMaker: false
    }
};

export const NeuralLandmarks = [
    { name: "GPT-4o Citadel", color: 0x74aa9c, score: 88, pos: {x: 150, z: 150} },
    { name: "Claude 3.5 Opus Spire", color: 0xd97757, score: 86, pos: {x: -150, z: 150} },
    { name: "Llama-3 Overlook", color: 0x0668E1, score: 82, pos: {x: 150, z: -150} },
    { name: "Mistral Large Obelisk", color: 0xf5d142, score: 78, pos: {x: -150, z: -150} },
    { name: "PostgreSQL Foundation", color: 0x336791, score: 95, pos: {x: 300, z: 0} },
    { name: "MongoDB Nexus", color: 0x47A248, score: 70, pos: {x: -300, z: 0} },
    { name: "Pinecone Vector Spire", color: 0x241f31, score: 75, pos: {x: 0, z: 300} },
    { name: "Hugging Face Plaza", color: 0xFFD21E, score: 90, pos: {x: 0, z: -300} }
];