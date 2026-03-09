import { defineComponent, Types } from 'bitecs';

// Position in 3D space
export const Position = defineComponent({
  x: Types.f32,
  y: Types.f32,
  z: Types.f32
});

// Defines what 3D model/mesh to render
export const Renderable = defineComponent({
  type: Types.ui8 
});

// Advanced Economy details per building
export const EconomyNode = defineComponent({
  computeProducer: Types.f32,
  computeConsumer: Types.f32,
  dataProducer: Types.f32,
  dataConsumer: Types.f32,
  researchProducer: Types.f32,
  
  tokenProducer: Types.f32,
  tokenConsumer: Types.f32,
  
  maintenanceCost: Types.f32,
  efficiency: Types.f32, 
  level: Types.ui8,
  age: Types.f32,

  // NEW: AI DISASTER MECHANIC
  hallucinationLevel: Types.f32, // 0.0 to 1.0 (Higher = bad data)
  isGlitching: Types.ui8         // 1 if active disaster
});

// Visual Customization (User choice)
export const VisualSettings = defineComponent({
  color: Types.ui32, // Custom hex color
  scaleY: Types.f32  // Height multiplier for benchmarks
});

// Connection for Data Tracing
export const DataPipeline = defineComponent({
  targetEid: Types.eid,
  active: Types.ui8,
  color: Types.ui32
});

console.log("[Components] bitECS Components updated with Disaster Mechanics.");
