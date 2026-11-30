// StarCraft Wars GDD v5.0: independent unit identities.
// Foundation only; not yet connected to the WarsWorld runtime.
export const unitIds = [
  "marine", "zealot", "firebat", "marauder", "dragoon", "medic",
  "highTemplar", "archon", "vulture", "siegeTank", "immortal", "reaver",
  "observer", "viking", "banshee", "phoenix", "battlecruiser", "tempest",
] as const;
export type StarcraftUnitId = (typeof unitIds)[number];
export type CommanderId = "raynor" | "artanis";
type Facility = "factory" | "advancedFactory" | "airport";
type Movement = "infantry" | "treads" | "tires" | "air";
type Classification = "biological" | "mechanical" | "psionic";
type UnitDefinition = {
  commander: CommanderId; facility: Facility; cost: number; movement: number;
  movementType: Movement; vision: number; defense: number;
  range: readonly [number, number] | null; mobileAttack: boolean;
  capture: boolean; classification: Classification; ammo: number | null;
  energy?: { max: number; starting: number; regeneration: number };
};
function unit(commander: CommanderId, facility: Facility, cost: number, movement: number,
  movementType: Movement, vision: number, defense: number, range: UnitDefinition["range"],
  capture: boolean, classification: Classification, ammo: number | null = null,
  mobileAttack = true, startingEnergy?: number): UnitDefinition {
  return { commander, facility, cost, movement, movementType, vision, defense, range,
    mobileAttack: range !== null && mobileAttack, capture, classification, ammo,
    ...(startingEnergy === undefined ? {} : { energy: { max: 100, starting: startingEnergy, regeneration: 10 } }) };
}
export const units: Record<StarcraftUnitId, UnitDefinition> = {
  marine: unit("raynor","factory",50,3,"infantry",2,100,[1,2],true,"biological"),
  zealot: unit("artanis","factory",100,3,"infantry",2,115,[1,1],true,"biological"),
  firebat: unit("raynor","factory",100,2,"infantry",2,110,[1,1],true,"biological"),
  marauder: unit("raynor","factory",150,2,"infantry",2,110,[1,2],true,"biological"),
  dragoon: unit("artanis","factory",175,4,"treads",3,105,[1,2],false,"mechanical"),
  medic: unit("raynor","factory",100,3,"infantry",2,100,null,true,"biological",null,false,50),
  highTemplar: unit("artanis","factory",250,2,"infantry",2,90,null,true,"biological",null,false,50),
  archon: unit("artanis","advancedFactory",500,4,"treads",2,130,[1,1],false,"psionic"),
  vulture: unit("raynor","advancedFactory",200,7,"tires",5,90,[1,2],false,"mechanical"),
  siegeTank: unit("raynor","advancedFactory",400,4,"treads",2,115,[2,5],false,"mechanical",5,false),
  immortal: unit("artanis","advancedFactory",400,4,"treads",2,125,[1,2],false,"mechanical"),
  reaver: unit("artanis","advancedFactory",350,2,"treads",2,105,[1,3],false,"mechanical",3),
  observer: unit("artanis","advancedFactory",150,5,"air",5,80,null,false,"mechanical"),
  viking: unit("raynor","airport",400,7,"air",3,110,[1,2],false,"mechanical",9),
  banshee: unit("raynor","airport",450,6,"air",3,100,[1,2],false,"mechanical",4,true,25),
  phoenix: unit("artanis","airport",350,8,"air",3,100,[1,1],false,"mechanical"),
  battlecruiser: unit("raynor","airport",1000,4,"air",3,130,[1,2],false,"mechanical",null,true,50),
  tempest: unit("artanis","airport",850,3,"air",3,115,[1,4],false,"mechanical"),
};
export const roster = (commander: CommanderId, facility?: Facility) =>
  unitIds.filter(id => units[id].commander === commander &&
    (facility === undefined || units[id].facility === facility));
