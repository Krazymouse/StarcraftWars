import type { Position } from "shared/schemas/position";
import { isSamePosition } from "shared/schemas/position";
import type { UnitWrapper } from "shared/wrappers/unit";
import { getStarcraftProperty } from "./map-tiles";
import { isStarcraftUnitId, unitMaxHP, units } from "./unit-registry";

export const captureMaximum = 20;

export function canStarcraftCapture(unit: UnitWrapper, position: Position) {
  const id = unit.data.type;
  const tile = unit.match.getTile(position);

  return (
    isStarcraftUnitId(id) &&
    units[id].capture &&
    "playerSlot" in tile &&
    unit.match.getPlayerBySlot(tile.playerSlot)?.team !== unit.player.team
  );
}

export function getStarcraftCaptureRemaining(unit: UnitWrapper, position: Position) {
  const previous =
    isSamePosition(unit.data.position, position) && "currentCapturePoints" in unit.data
      ? unit.data.currentCapturePoints
      : undefined;
  return Math.max(0, (previous ?? captureMaximum) - unit.getVisualHP());
}

export function canStarcraftJoin(source: UnitWrapper, destination: UnitWrapper) {
  return (
    source !== destination &&
    source.player === destination.player &&
    source.data.type === destination.data.type &&
    destination.getVisualHP() < 10
  );
}

export function getStarcraftJoin(source: UnitWrapper, destination: UnitWrapper) {
  const displayedHP = source.getVisualHP() + destination.getVisualHP();
  const sourceEnergy = source.getEnergy();
  const destinationEnergy = destination.getEnergy();
  const destinationAmmo = destination.getAmmo();

  return {
    hp: Math.min(unitMaxHP, displayedHP * 10),
    ammo: destinationAmmo === null ? null : destinationAmmo + (source.getAmmo() ?? 0),
    energy:
      sourceEnergy === null || destinationEnergy === null
        ? null
        : Math.floor(
            (sourceEnergy * source.getHP() + destinationEnergy * destination.getHP()) /
              (source.getHP() + destination.getHP()),
          ),
    refund: Math.floor((source.getBuildCost() * Math.max(0, displayedHP - 10)) / 10),
  };
}

export function repairStarcraftUnit(unit: UnitWrapper) {
  const tile = unit.getTile();
  const id = unit.data.type;

  if (!isStarcraftUnitId(id) || !("playerSlot" in tile) || !unit.player.owns(tile)) {
    return;
  }

  const healing = getStarcraftProperty(tile.type).healing;
  const target = units[id].movementType === "air" ? "air" : "ground";

  if (healing !== target) {
    return;
  }

  unit.resupply();
  const repaired = Math.min(20, unitMaxHP - unit.getHP());
  const cost = Math.ceil((unit.getBuildCost() * repaired) / 100);

  if (unit.player.data.funds >= cost) {
    unit.player.data.funds -= cost;
    unit.setHp(unit.getHP() + repaired);
  }
}
