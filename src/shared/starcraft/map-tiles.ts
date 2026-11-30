import type { PropertyTileType, TileType } from "shared/schemas/tile";
import { properties, terrains } from "./terrain";
import type { Facility, MovementType } from "./unit-registry";

export const productionTiles = {
  factory: "base",
  advancedFactory: "port",
  airport: "airport",
} as const satisfies Record<Facility, PropertyTileType>;

const propertyByTile = {
  base: "factory",
  port: "advancedFactory",
  airport: "airport",
  hq: "hq",
  city: "mineralOutpost",
  lab: "researchLab",
  commtower: "communicationsTower",
  crystal: "crystal",
} as const satisfies Record<PropertyTileType, keyof typeof properties>;

export function getStarcraftProperty(type: PropertyTileType) {
  return properties[propertyByTile[type]];
}

const terrainByTile = {
  plain: "plains",
  forest: "forest",
  mountain: "mountain",
  road: "road",
  river: "river",
  sea: "deepWater",
  reef: "deepWater",
  shoal: "plains",
  unusedSilo: "plains",
  usedSilo: "plains",
  pipe: "barrier",
  pipeSeam: "barrier",
  bridge: "bridge",
  base: "property",
  port: "property",
  airport: "property",
  city: "property",
  lab: "property",
  commtower: "property",
  crystal: "property",
  hq: "hq",
} as const satisfies Record<TileType, keyof typeof terrains>;

export function getStarcraftMovementCost(movement: MovementType, tile: TileType): number | null {
  return terrains[terrainByTile[tile]].movement[movement];
}

export function getStarcraftDefenseStars(tile: TileType): number {
  return terrains[terrainByTile[tile]].defenseStars;
}
