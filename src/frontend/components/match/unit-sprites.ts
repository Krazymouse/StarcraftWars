import type { AdvanceWarsUnitType, UnitType } from "shared/schemas/unit";
import { isStarcraftUnitId, type StarcraftUnitId } from "shared/starcraft/unit-registry";

const placeholders = {
  marine: "infantry",
  marauder: "mech",
  firebat: "antiAir",
  medic: "apc",
  vulture: "recon",
  siegeTank: "rocket",
  viking: "fighter",
  banshee: "battleCopter",
  battlecruiser: "bomber",
  zealot: "infantry",
  dragoon: "tank",
  highTemplar: "mech",
  archon: "megaTank",
  immortal: "neoTank",
  reaver: "artillery",
  observer: "transportCopter",
  phoenix: "fighter",
  tempest: "stealth",
} as const satisfies Record<StarcraftUnitId, AdvanceWarsUnitType>;

export function getUnitSpriteKey(type: UnitType): AdvanceWarsUnitType {
  return isStarcraftUnitId(type) ? placeholders[type] : type;
}
