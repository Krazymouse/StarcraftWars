import type { MovementType } from "./unit-registry";

type MovementCosts = Readonly<Record<MovementType, number | null>>;
type TerrainDefinition = { movement: MovementCosts; defenseStars: number };

const roads = { infantry: 1, treads: 1, tires: 1, air: 1 } satisfies MovementCosts;
const infantryOnly = { infantry: 2, treads: null, tires: null, air: 1 } satisfies MovementCosts;

export const terrains = {
  plains: { movement: { infantry: 1, treads: 1, tires: 2, air: 1 }, defenseStars: 1 },
  forest: { movement: { infantry: 1, treads: 2, tires: 3, air: 1 }, defenseStars: 2 },
  mountain: { movement: infantryOnly, defenseStars: 4 },
  road: { movement: roads, defenseStars: 0 },
  river: { movement: infantryOnly, defenseStars: 0 },
  deepWater: {
    movement: { infantry: null, treads: null, tires: null, air: 1 },
    defenseStars: 0,
  },
  barrier: {
    movement: { infantry: null, treads: null, tires: null, air: null },
    defenseStars: 0,
  },
  bridge: { movement: roads, defenseStars: 0 },
  property: { movement: roads, defenseStars: 3 },
  hq: { movement: roads, defenseStars: 4 },
} as const satisfies Record<string, TerrainDefinition>;

export const infantryMountainVisionBonus = 2;

export const properties = {
  hq: { income: 50, healing: "ground" },
  mineralOutpost: { income: 50, healing: "ground" },
  factory: { income: 50, healing: "ground" },
  advancedFactory: { income: 50, healing: "ground" },
  airport: { income: 50, healing: "air" },
  researchLab: { income: 50, healing: "ground" },
  communicationsTower: { income: 0, healing: null },
  crystal: { income: 0, healing: null },
} as const satisfies Record<string, { income: number; healing: "ground" | "air" | null }>;
