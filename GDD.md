# AI Metropolis - Game Design Document (GDD)

## 1. Game Concept
**Title:** AI Metropolis
**Genre:** Simulation / City Builder
**Core Loop:** Build AI models (buildings) → Provide datasets/compute → Generate inference/research → Upgrade/Unlock new models → Progress through AI Eras.

### Visual Style
- Modern high-end graphics using a stylized Cyberpunk AI aesthetic.
- Buildings are represented as AI Models (e.g., LLM Towers, Data Centers, VLM Villas).
- Data flows visualized as glowing streams and drone agents.
- GPU-accelerated rendering with procedural lighting and post-processing.

## 2. Gameplay Systems
### 2.1 AI Model Economy
- **Inputs:** Compute, Data, Energy, Research.
- **Outputs:** Inference capacity, Revenue, Research points.
- **Buildings:** Small Models (Research Offices), Medium Models, LLM Towers (Skyscrapers).

### 2.2 Model Evolution
- Models can be upgraded: Small → Medium → Large. Requires compute, datasets, and research points.

### 2.3 Agent Networks & Data Flow
- Physical drones (Agents) transport data, automate tasks, and label data.
- Glowing pipelines transport datasets from Warehouses to Training Labs to LLM Towers.

### 2.4 Infrastructure & Research
- Manage GPU clusters (Power/Compute), Electricity, and Cooling.
- Universities research new architectures (Transformers, Diffusion, MoE).

### 2.5 Eras of Progress
- Phase 1: Classic ML → Phase 2: Deep Learning → Phase 3: Large Models → Phase 4: AI Agents → Phase 5: Autonomous AI Society.

## 3. Technology Stack & Architecture
We selected **Option C: Web-based using Three.js + WebGL/WebGPU + ECS (bitECS)**.
**Reasoning:** 
1. **Accessibility & Distribution:** Web-based allows instant play without a 50GB download, perfect for a wide audience.
2. **Scalability:** bitECS is extremely fast and can easily handle 10,000+ entities (data streams, drones, buildings).
3. **Graphics:** Three.js supports PBR, Instanced Rendering, Post-processing (Bloom/Volumetrics), fulfilling the "Cyberpunk AI city" visual requirements.
4. **Modularity:** An ECS architecture separates state (Components) from logic (Systems) and visualization (Renderer).

### Architecture Diagram (ECS Pattern)
- **Entities:** UUIDs representing Buildings, Drones, Data Packets.
- **Components:** Transform, BuildingData, ResourceConsumer, ResourceProducer, Renderable.
- **Systems:** EconomySystem, DataFlowSystem, AgentSystem, RenderSystem.
- **Rendering:** Three.js mapping Entities to InstancedMesh instances for maximum performance.
- **UI:** HTML/CSS/DOM overlay hooked into the ECS state.
