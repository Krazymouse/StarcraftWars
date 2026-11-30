export const legacyPowerChargePerStar = 450;

import { roster, type CommanderId, type StarcraftUnitId } from "./unit-registry";

export const powerMeterRules = {
  initialChargePerStar: 300,
  costIncreasePerActivationPercent: 20,
  maximumCostPercent: 200,
  dealtDamageChargePercent: 50,
  receivedDamageChargePercent: 100,
  ownerAttackBonus: 10,
  ownerDefenseBonus: 10,
} as const;

type Power = {
  name: string;
  stars: number;
  effect:
    | { type: "refresh"; units: readonly StarcraftUnitId[]; hpCost: number; doubleCapture: true }
    | { type: "scanAndDeploy"; scanSideLength: number; unit: StarcraftUnitId; shape: "cross" }
    | { type: "strike"; shape: "cross"; damage: number; nonlethal: true }
    | { type: "alliedDefense"; defenseBonus: number };
};

type CommanderDefinition = {
  name: string;
  race: "terran" | "protoss";
  production: readonly StarcraftUnitId[];
  normalPower: Power;
  superPower: Power;
};

export const commanders = {
  raynor: {
    name: "Raynor",
    race: "terran",
    production: roster("raynor"),
    normalPower: {
      name: "Stimpack",
      stars: 4,
      effect: {
        type: "refresh",
        units: ["marine", "firebat", "marauder"],
        hpCost: 20,
        doubleCapture: true,
      },
    },
    superPower: {
      name: "Orbital Command",
      stars: 6,
      effect: { type: "scanAndDeploy", scanSideLength: 3, unit: "marine", shape: "cross" },
    },
  },
  artanis: {
    name: "Artanis",
    race: "protoss",
    production: roster("artanis"),
    normalPower: {
      name: "Orbital Strike",
      stars: 5,
      effect: { type: "strike", shape: "cross", damage: 30, nonlethal: true },
    },
    superPower: {
      name: "Shield Overcharge",
      stars: 8,
      effect: { type: "alliedDefense", defenseBonus: 30 },
    },
  },
} as const satisfies Record<CommanderId, CommanderDefinition>;
