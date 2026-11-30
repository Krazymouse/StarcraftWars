// StarCraft Wars GDD v5.0: independent unit identities.
export const unitIds = [
  "marine",
  "zealot",
  "firebat",
  "marauder",
  "dragoon",
  "medic",
  "highTemplar",
  "archon",
  "vulture",
  "siegeTank",
  "immortal",
  "reaver",
  "observer",
  "viking",
  "banshee",
  "phoenix",
  "battlecruiser",
  "tempest",
] as const;
export type StarcraftUnitId = (typeof unitIds)[number];
export const commanderIds = ["raynor", "artanis"] as const;
export type CommanderId = (typeof commanderIds)[number];

export function isStarcraftUnitId(type: string): type is StarcraftUnitId {
  return Object.hasOwn(units, type);
}
export type Facility = "factory" | "advancedFactory" | "airport";
export type MovementType = "infantry" | "treads" | "tires" | "air";
export type Classification = "biological" | "mechanical" | "psionic";
export const unitMaxHP = 100;
export const unitBaseAttack = 100;

type TargetClass = "ground" | "air" | "both";
type Weapon = { name: string; targets: TargetClass };
type WeaponInput = Weapon & { ammo: number | "unlimited" };
export type UnitDefinition = {
  commander: CommanderId;
  facility: Facility;
  cost: number;
  movement: number;
  movementType: MovementType;
  vision: number;
  defense: number;
  range: readonly [number, number] | null;
  mobileAttack: boolean;
  capture: boolean;
  classification: Classification;
  weapon: Weapon | null;
  ammo: number | null;
  energy?: { max: number; starting: number; regeneration: number };
};
function unit(
  commander: CommanderId,
  facility: Facility,
  cost: number,
  movement: number,
  movementType: MovementType,
  vision: number,
  defense: number,
  range: UnitDefinition["range"],
  capture: boolean,
  classification: Classification,
  weapon: WeaponInput | null,
  mobileAttack = true,
  startingEnergy?: number,
): UnitDefinition {
  return {
    commander,
    facility,
    cost,
    movement,
    movementType,
    vision,
    defense,
    range,
    mobileAttack: range !== null && mobileAttack,
    capture,
    classification,
    weapon: weapon === null ? null : { name: weapon.name, targets: weapon.targets },
    ammo: typeof weapon?.ammo === "number" ? weapon.ammo : null,
    ...(startingEnergy === undefined
      ? {}
      : { energy: { max: 100, starting: startingEnergy, regeneration: 10 } }),
  };
}
export const units: Record<StarcraftUnitId, UnitDefinition> = {
  marine: unit("raynor", "factory", 50, 3, "infantry", 2, 100, [1, 2], true, "biological", {
    name: "C-14 Gauss Rifle",
    targets: "both",
    ammo: "unlimited",
  }),
  zealot: unit("artanis", "factory", 100, 3, "infantry", 2, 115, [1, 1], true, "biological", {
    name: "Psi Blades",
    targets: "ground",
    ammo: "unlimited",
  }),
  firebat: unit("raynor", "factory", 100, 2, "infantry", 2, 110, [1, 1], true, "biological", {
    name: "Flamethrower",
    targets: "ground",
    ammo: "unlimited",
  }),
  marauder: unit("raynor", "factory", 150, 2, "infantry", 2, 110, [1, 2], true, "biological", {
    name: "Punisher Grenades",
    targets: "ground",
    ammo: "unlimited",
  }),
  dragoon: unit("artanis", "factory", 175, 4, "treads", 3, 105, [1, 2], false, "mechanical", {
    name: "Phase Disruptor",
    targets: "both",
    ammo: "unlimited",
  }),
  medic: unit(
    "raynor",
    "factory",
    100,
    3,
    "infantry",
    2,
    100,
    null,
    true,
    "biological",
    null,
    false,
    50,
  ),
  highTemplar: unit(
    "artanis",
    "factory",
    250,
    2,
    "infantry",
    2,
    90,
    null,
    true,
    "biological",
    null,
    false,
    50,
  ),
  archon: unit("artanis", "advancedFactory", 500, 4, "treads", 2, 130, [1, 1], false, "psionic", {
    name: "Psionic Shockwave",
    targets: "both",
    ammo: "unlimited",
  }),
  vulture: unit("raynor", "advancedFactory", 200, 7, "tires", 5, 90, [1, 2], false, "mechanical", {
    name: "Fragmentation Grenades",
    targets: "ground",
    ammo: "unlimited",
  }),
  siegeTank: unit(
    "raynor",
    "advancedFactory",
    400,
    4,
    "treads",
    2,
    115,
    [2, 5],
    false,
    "mechanical",
    { name: "Stationary artillery", targets: "ground", ammo: 5 },
    false,
  ),
  immortal: unit(
    "artanis",
    "advancedFactory",
    400,
    4,
    "treads",
    2,
    125,
    [1, 2],
    false,
    "mechanical",
    { name: "Phase Disruptor Cannons", targets: "ground", ammo: "unlimited" },
  ),
  reaver: unit(
    "artanis",
    "advancedFactory",
    350,
    2,
    "treads",
    2,
    105,
    [1, 3],
    false,
    "mechanical",
    { name: "Scarab", targets: "ground", ammo: 3 },
  ),
  observer: unit(
    "artanis",
    "advancedFactory",
    150,
    5,
    "air",
    5,
    80,
    null,
    false,
    "mechanical",
    null,
  ),
  viking: unit("raynor", "airport", 400, 7, "air", 3, 110, [1, 2], false, "mechanical", {
    name: "Lanzer Torpedoes",
    targets: "air",
    ammo: 9,
  }),
  banshee: unit(
    "raynor",
    "airport",
    450,
    6,
    "air",
    3,
    100,
    [1, 2],
    false,
    "mechanical",
    { name: "Backlash Rockets", targets: "ground", ammo: 4 },
    true,
    25,
  ),
  phoenix: unit("artanis", "airport", 350, 8, "air", 3, 100, [1, 1], false, "mechanical", {
    name: "Ion Cannons",
    targets: "air",
    ammo: "unlimited",
  }),
  battlecruiser: unit(
    "raynor",
    "airport",
    1000,
    4,
    "air",
    3,
    130,
    [1, 2],
    false,
    "mechanical",
    { name: "Laser Batteries", targets: "both", ammo: "unlimited" },
    true,
    50,
  ),
  tempest: unit("artanis", "airport", 850, 3, "air", 3, 115, [1, 4], false, "mechanical", {
    name: "Resonance Coil",
    targets: "both",
    ammo: "unlimited",
  }),
};
export const roster = (commander: CommanderId, facility?: Facility) =>
  unitIds.filter(
    (id) =>
      units[id].commander === commander &&
      (facility === undefined || units[id].facility === facility),
  );
