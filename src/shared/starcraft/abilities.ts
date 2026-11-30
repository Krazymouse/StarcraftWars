import type { StarcraftUnitId } from "./unit-registry";

// HP amounts use the same 0–100 scale as unit health.
type AbilitySource = { unit: StarcraftUnitId; name: string };
type UnitTarget = { range: readonly [number, number]; targets: "friendlyBiological" | "enemy" };

export type AbilityDefinition = AbilitySource &
  (
    | ({ type: "heal"; energyCost: number; healing: number; mobile: true } & UnitTarget)
    | {
        type: "areaDamage";
        energyCost: number;
        damage: number;
        range: readonly [number, number];
        shape: "cross";
        friendlyFire: true;
        nonlethal: true;
        mobile: true;
      }
    | { type: "toggleCloak"; energyCost: number; upkeep: number; regenerationWhileCloaked: 0 }
    | ({
        type: "damage";
        energyCost: number;
        damage: number;
        nonlethal: false;
        mobile: true;
      } & UnitTarget)
    | { type: "permanentCloak" }
    | {
        type: "pathDamage";
        damage: number;
        targets: "enemyAir";
        nonlethal: true;
        radius: number;
        includesEndpoints: true;
        cloakedTargetsImmune: true;
      }
  );

export const abilities = {
  heal: {
    unit: "medic",
    name: "Heal",
    type: "heal",
    energyCost: 25,
    healing: 20,
    range: [1, 1],
    targets: "friendlyBiological",
    mobile: true,
  },
  psionicStorm: {
    unit: "highTemplar",
    name: "Psionic Storm",
    type: "areaDamage",
    energyCost: 50,
    damage: 20,
    range: [1, 3],
    shape: "cross",
    friendlyFire: true,
    nonlethal: true,
    mobile: true,
  },
  cloak: {
    unit: "banshee",
    name: "Cloak",
    type: "toggleCloak",
    energyCost: 25,
    upkeep: 10,
    regenerationWhileCloaked: 0,
  },
  yamatoCannon: {
    unit: "battlecruiser",
    name: "Yamato Cannon",
    type: "damage",
    energyCost: 75,
    damage: 90,
    range: [1, 3],
    targets: "enemy",
    nonlethal: false,
    mobile: true,
  },
  permanentCloak: { unit: "observer", name: "Permanent Cloak", type: "permanentCloak" },
  strafe: {
    unit: "phoenix",
    name: "Strafe",
    type: "pathDamage",
    damage: 20,
    targets: "enemyAir",
    nonlethal: true,
    radius: 1,
    includesEndpoints: true,
    cloakedTargetsImmune: true,
  },
} as const satisfies Record<string, AbilityDefinition>;

export type AbilityId = keyof typeof abilities;

export const targetedAbilities = ["heal", "psionicStorm", "yamatoCannon"] as const;
export const activeAbilities = [...targetedAbilities, "cloak", "decloak", "strafe"] as const;
export type TargetedAbilityId = (typeof targetedAbilities)[number];
export type ActiveAbilityId = (typeof activeAbilities)[number];

export function isTargetedAbility(id: ActiveAbilityId): id is TargetedAbilityId {
  return targetedAbilities.some((ability) => ability === id);
}

export function getActiveAbilityLabel(id: ActiveAbilityId) {
  return id === "decloak" ? "Decloak" : abilities[id].name;
}
