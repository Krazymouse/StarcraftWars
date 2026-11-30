import type { WWMap } from "@prisma/client";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import {
  applyMainEventToMatch,
  applySubEventToMatch,
} from "shared/match-logic/events/apply-event-to-match";
import type { MainAction, SubAction } from "shared/schemas/action";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { Position } from "shared/schemas/position";
import type { Tile } from "shared/schemas/tile";
import { unitMaxHP, units, type StarcraftUnitId } from "shared/starcraft/unit-registry";
import type { MainEventWithSubEvents } from "shared/types/events";
import type { ChangeableTile, PlayerInMatch } from "shared/types/server-match-state";
import { MatchWrapper } from "shared/wrappers/match";
import { UnitWrapper } from "shared/wrappers/unit";

export function scenario(fogOfWar = false, terrain: [Position, Tile][] = [], teamMapping = [0, 1]) {
  const tiles: Tile[][] = Array.from({ length: 6 }, () =>
    Array.from({ length: 12 }, () => ({ type: "road", variant: "right-left" })),
  );
  const changeableTiles: ChangeableTile[] = [];

  for (const [[x, y], tile] of terrain) {
    tiles[y][x] = tile;

    if ("playerSlot" in tile) {
      changeableTiles.push({ ...tile, position: [x, y] });
    }
  }

  const map: WWMap = {
    id: "combat-map",
    name: "Combat",
    tiles,
    predeployedUnits: [],
    numberOfPlayers: teamMapping.length,
    createdAt: new Date(0),
  };
  const players = teamMapping.map(
    (_, slot): PlayerInMatch => ({
      id: String(slot),
      name: String(slot),
      slot,
      hasCurrentTurn: slot === 0,
      army: slot === 0 ? "blue-moon" : "orange-star",
      coId: { name: slot === 0 ? "raynor" : "artanis", version: starcraftRuleset },
      status: "alive",
      funds: 0,
      powerMeter: 0,
      timesPowerUsed: 0,
      COPowerState: "no-power",
    }),
  );
  const match = new MatchWrapper(
    "combat",
    "standard",
    changeableTiles,
    {
      ruleset: starcraftRuleset,
      fogOfWar,
      fundsPerProperty: 50,
      unitCapPerPlayer: 50,
      teamMapping,
      weatherSetting: "clear",
      bannedUnitTypes: [],
      labUnitTypes: [],
      captureLimit: 50,
      dayLimit: 50,
    },
    "playing",
    map,
    players,
    [],
    UnitWrapper,
    0,
  );

  function add(
    playerSlot: number,
    type: StarcraftUnitId,
    position: Position,
    overrides: { hp?: number; ammo?: number; energy?: number } = {},
  ) {
    const { ammo, energy } = units[type];
    return match.getPlayerBySlot(playerSlot)!.addUnwrappedUnit({
      type,
      position,
      isReady: true,
      stats: {
        hp: unitMaxHP,
        ...(ammo === null ? {} : { ammo }),
        ...(energy === undefined ? {} : { energy: energy.starting }),
        ...overrides,
      },
    });
  }

  return { match, add };
}

export function apply(match: MatchWrapper, event: MainEventWithSubEvents) {
  applyMainEventToMatch(match, event);

  if (event.type === "move") {
    applySubEventToMatch(match, event);
  }
}

export function act(match: MatchWrapper, action: MainAction) {
  const event = prepareStarcraftAction(match, action);
  apply(match, event);
  return event;
}

export function move(path: Position[], subAction: SubAction = { type: "wait" }): MainAction {
  return { type: "move", path, subAction };
}

export function attack(path: Position[], defenderPosition: Position) {
  return move(path, { type: "attack", defenderPosition });
}

export function passRound(match: MatchWrapper) {
  act(match, { type: "passTurn" });
  act(match, { type: "passTurn" });
}
