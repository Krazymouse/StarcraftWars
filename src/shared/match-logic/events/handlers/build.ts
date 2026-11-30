import { DispatchableError } from "shared/DispatchedError";
import type { BuildAction } from "shared/schemas/action";
import type { BuildEvent } from "shared/types/events";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import { resolveStarcraftStats } from "shared/starcraft/effective-stats";
import type { UnitWithVisibleStats } from "../../../schemas/unit";
import { isStarcraftUnitId, unitMaxHP } from "shared/starcraft/unit-registry";
import { getProductionCost } from "../../production";
import { unitPropertiesMap } from "../../game-constants/unit-properties";
import type { MainActionToEvent } from "../handler-types";

export const buildActionToEvent: MainActionToEvent<BuildAction> = (match, action) => {
  if (match.status !== "playing") {
    throw new DispatchableError("The match must be playing to build units");
  }

  const player = match.getCurrentTurnPlayer();

  if (player.data.status !== "alive") {
    throw new DispatchableError("Only an active player can build units");
  }

  if (match.map.isOutOfBounds(action.position)) {
    throw new DispatchableError("Build position is outside the map");
  }

  const tile = match.getTile(action.position);

  if (!player.owns(tile)) {
    throw new DispatchableError("You don't own this facility");
  }

  const cost = getProductionCost(player, tile.type, action.unitType);

  if (cost === null) {
    throw new DispatchableError("This unit is unavailable at this facility");
  }

  if (player.getUnits().length >= match.rules.unitCapPerPlayer) {
    throw new DispatchableError("Unit cap reached");
  }

  if (cost > player.data.funds) {
    throw new DispatchableError("You don't have enough funds to build this unit");
  }

  if (match.getUnit(action.position) !== undefined) {
    const occupied = !match.isStarcraft() || player.team.canSeeUnitAtPosition(action.position);
    throw new DispatchableError(
      occupied ? "This facility is occupied" : "This facility is unavailable",
    );
  }

  return {
    type: "build",
    unitType: action.unitType,
    position: action.position,
    cost,
  };
};

const createUnitFromBuildEvent = (
  player: PlayerInMatchWrapper,
  event: BuildEvent,
): UnitWithVisibleStats => {
  const { unitType } = event;
  const { slot: playerSlot } = player.data;

  if (isStarcraftUnitId(unitType)) {
    const { ammo, energy } = resolveStarcraftStats(unitType, player.data.research ?? []);
    return {
      type: unitType,
      playerSlot,
      position: event.position,
      isReady: false,
      stats: {
        hp: unitMaxHP,
        ...(ammo === null ? {} : { ammo }),
        ...(energy === undefined ? {} : { energy: energy.starting }),
      },
    };
  }

  const unitProperties = unitPropertiesMap[unitType];

  const partialUnit = {
    playerSlot,
    position: event.position,
    stats: {
      fuel: unitProperties.initialFuel,
      hp: 100,
    },
    isReady: false,
  } satisfies Partial<UnitWithVisibleStats>;

  if ("initialAmmo" in unitProperties) {
    const partialUnitWithAmmo = {
      ...partialUnit,
      stats: {
        ...partialUnit.stats,
        ammo: unitProperties.initialAmmo,
      },
    } satisfies Partial<UnitWithVisibleStats>;

    switch (unitType) {
      case "artillery":
      case "mech":
      case "tank":
      case "missile":
      case "rocket":
      case "mediumTank":
      case "neoTank":
      case "megaTank":
      case "battleCopter":
      case "bomber":
      case "fighter":
      case "battleship":
      case "pipeRunner":
      case "antiAir":
        return {
          type: unitType,
          ...partialUnitWithAmmo,
        };
      case "stealth":
      case "sub":
        return {
          type: unitType,
          ...partialUnitWithAmmo,
          hidden: false,
        };
      case "carrier":
      case "cruiser":
        return {
          type: unitType,
          ...partialUnitWithAmmo,
          loadedUnit: null,
          loadedUnit2: null,
        };
    }
  }

  switch (unitType) {
    case "infantry":
    case "recon":
    case "blackBomb":
      return {
        type: unitType,
        ...partialUnit,
      };
    case "apc":
    case "transportCopter":
      return {
        type: unitType,
        ...partialUnit,
        loadedUnit: null,
      };
    case "blackBoat":
    case "lander":
      return {
        type: unitType,
        ...partialUnit,
        loadedUnit: null,
        loadedUnit2: null,
      };
    default:
      throw new Error(`Invalid Advance Wars build: ${unitType}`);
  }
};

export const applyBuildEvent = (match: MatchWrapper, event: BuildEvent) => {
  const player = match.getCurrentTurnPlayer();

  if (isStarcraftUnitId(event.unitType) !== match.isStarcraft()) {
    throw new Error("The build event's unit belongs to a different ruleset");
  }

  const unit = player.addUnwrappedUnit(createUnitFromBuildEvent(player, event));
  player.data.funds -= event.cost ?? unitPropertiesMap[event.unitType].cost;
  return unit;
};
