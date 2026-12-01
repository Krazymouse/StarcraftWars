import type { Player } from "@prisma/client";
import type { COPowerState } from "shared/match-logic/co";
import type { Army } from "shared/schemas/army";
import type { MatchCommander } from "shared/schemas/co";
import type { PlayerSlot } from "shared/schemas/player-slot";
import type { Position } from "shared/schemas/position";
import type { PropertyTileType, UnusedSiloTileType } from "shared/schemas/tile";
import type { ResearchId } from "shared/starcraft/research";
import type { PipeSeamTileType } from "../schemas/variable-tiles";

export type CapturableTile = {
  type: PropertyTileType;
  playerSlot: PlayerSlot;
  position: Position;
  // capture points are stored in unit
};

type LaunchableSiloTile = {
  type: UnusedSiloTileType;
  fired: boolean;
  position: Position;
};

type PipeSeamTile = {
  type: PipeSeamTileType;
  hp: number;
  position: Position;
};

export type ChangeableTile = CapturableTile | LaunchableSiloTile | PipeSeamTile;

export type PlayerInMatch = {
  slot: PlayerSlot;
  hasCurrentTurn?: boolean;
  id: Player["id"];
  name: Player["name"];
  ready?: boolean;
  coId: MatchCommander;
  research?: ResearchId[];
  isHost?: true;
  status: "surrendered" | "alive" | "routed" | "captured" | "crystals-lost";
  funds: number;
  powerMeter: number;
  timesPowerUsed: number;
  army: Army;
  COPowerState: COPowerState;
  starcraftScan?: { center: Position; sideLength: number; awaitingDeployment: boolean };
};

export const createNeutralPlayerInMatch: () => PlayerInMatch = () => {
  return {
    slot: -1,
    hasCurrentTurn: false,
    id: "Neutral",
    name: "Neutral",
    ready: true,
    coId: { name: "adder", version: "AW2" },
    status: "alive",
    funds: 0,
    powerMeter: 0,
    timesPowerUsed: 0,
    army: "black-hole",
    COPowerState: "no-power",
  };
};
