import type { MatchStatus } from "@prisma/client";
import type { Position } from "shared/schemas/position";
import type { WWUnit } from "shared/schemas/unit";
import type { ChangeableTile, PlayerInMatch } from "./server-match-state";

export type BattlefieldAnimation = {
  movement?: { unit: WWUnit; segments: Position[][]; endsVisible?: boolean };
  impact?: {
    kind: "attack" | "capture" | "ability" | "production" | "interrupted";
    positions: Position[];
  };
};

export type StarcraftBoardView = {
  revision: number;
  changeableTiles: ChangeableTile[];
  units: WWUnit[];
  players: PlayerInMatch[];
  status: MatchStatus;
  turn: number;
};

export type StarcraftBoardUpdate = {
  revision: number;
  changedUnits: WWUnit[];
  removedUnitIds: string[];
  changedTiles: ChangeableTile[];
  changedPlayers: PlayerInMatch[];
  status: MatchStatus;
  turn: number;
  animation?: BattlefieldAnimation;
};

export function applyStarcraftBoardUpdate<Snapshot extends StarcraftBoardView>(
  previous: Snapshot,
  update: StarcraftBoardUpdate,
): Snapshot {
  const units = new Map(previous.units.map((unit) => [unit.renderId, unit]));
  const tiles = new Map(previous.changeableTiles.map((tile) => [tile.position.join(","), tile]));
  const players = new Map(previous.players.map((player) => [player.slot, player]));

  for (const id of update.removedUnitIds) {
    units.delete(id);
  }
  for (const unit of update.changedUnits) {
    units.set(unit.renderId, unit);
  }
  for (const tile of update.changedTiles) {
    tiles.set(tile.position.join(","), tile);
  }
  for (const player of update.changedPlayers) {
    players.set(player.slot, player);
  }

  return {
    ...previous,
    revision: update.revision,
    status: update.status,
    turn: update.turn,
    units: Array.from(units.values()),
    changeableTiles: Array.from(tiles.values()),
    players: Array.from(players.values()),
  };
}
