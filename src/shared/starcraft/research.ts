import type { AbilityId } from "./abilities";
import type { CommanderId, StarcraftUnitId } from "./unit-registry";

export type ResearchEffect =
  | {
      type: "slowOnInitiatedAttack";
      unit: StarcraftUnitId;
      movement: number;
      durationTurns: number;
      ignorePassableTerrainCost: true;
    }
  | { type: "heal"; ability: AbilityId; healing: number; range: readonly [number, number] }
  | { type: "unlock"; ability: AbilityId }
  | { type: "energy"; unit?: StarcraftUnitId; starting: "maximum"; regenerationBonus: number }
  | { type: "movement"; unit: StarcraftUnitId; movement: number }
  | { type: "range"; unit: StarcraftUnitId; range: readonly [number, number] }
  | { type: "ammo"; unit: StarcraftUnitId; maximum: number };

type ResearchDefinition = {
  name: string;
  commander: CommanderId;
  cost: number;
  effect: ResearchEffect;
};

export const research = {
  R007: {
    name: "Concussive Shells",
    commander: "raynor",
    cost: 250,
    effect: {
      type: "slowOnInitiatedAttack",
      unit: "marauder",
      movement: 1,
      durationTurns: 1,
      ignorePassableTerrainCost: true,
    },
  },
  R008: {
    name: "Nano Projectors",
    commander: "raynor",
    cost: 250,
    effect: { type: "heal", ability: "heal", healing: 30, range: [1, 2] },
  },
  R013: {
    name: "Cloaking Field",
    commander: "raynor",
    cost: 500,
    effect: { type: "unlock", ability: "cloak" },
  },
  R014: {
    name: "Cellular Reactor",
    commander: "raynor",
    cost: 500,
    effect: { type: "energy", starting: "maximum", regenerationBonus: 5 },
  },
  R001: {
    name: "Charge",
    commander: "artanis",
    cost: 150,
    effect: { type: "movement", unit: "zealot", movement: 4 },
  },
  R003: {
    name: "Singularity Charge",
    commander: "artanis",
    cost: 250,
    effect: { type: "range", unit: "dragoon", range: [1, 3] },
  },
  R018: {
    name: "Khaydarin Amulet",
    commander: "artanis",
    cost: 500,
    effect: { type: "energy", unit: "highTemplar", starting: "maximum", regenerationBonus: 5 },
  },
  R023: {
    name: "Scarab Capacity",
    commander: "artanis",
    cost: 200,
    effect: { type: "ammo", unit: "reaver", maximum: 6 },
  },
  R025: {
    name: "Anion Pulse-Crystals",
    commander: "artanis",
    cost: 250,
    effect: { type: "unlock", ability: "strafe" },
  },
} as const satisfies Record<string, ResearchDefinition>;

export type ResearchId = keyof typeof research;

export const researchIds = Object.keys(research) as [ResearchId, ...ResearchId[]];
