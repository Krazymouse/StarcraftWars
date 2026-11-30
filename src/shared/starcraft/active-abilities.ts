import { powerMeterRules } from "./commanders";
import { DispatchableError } from "shared/DispatchedError";
import type { StarcraftAbilityAction } from "shared/schemas/action";
import {
  getDistance,
  getFinalPositionSafe,
  type Path,
  type Position,
} from "shared/schemas/position";
import type { StarcraftAbilityEvent } from "shared/types/events";
import type { UnitWrapper } from "shared/wrappers/unit";
import { activeAbilities, isTargetedAbility, type ActiveAbilityId } from "./abilities";
import { unitMaxHP } from "./unit-registry";

function readyAbility(caster: UnitWrapper, id: ActiveAbilityId, path: Path) {
  const ability = caster.getStarcraftAbility(id === "decloak" ? "cloak" : id);

  if (ability === undefined) {
    return undefined;
  }

  const cloaked = caster.isStarcraftCloaked();

  if (
    (id === "cloak" && cloaked) ||
    (id === "decloak" && !cloaked) ||
    (id === "strafe" && path.length < 2)
  ) {
    return undefined;
  }

  const cost = id !== "decloak" && "energyCost" in ability ? ability.energyCost : 0;

  if (cost > (caster.getEnergy() ?? 0)) {
    return undefined;
  }

  return { ability, cost };
}

function matchesUnitTarget(
  caster: UnitWrapper,
  destination: Position,
  target: UnitWrapper,
  targets: "friendlyBiological" | "enemy",
) {
  if (
    target === caster ||
    !caster.player.team.canSeeStarcraftUnit(target) ||
    !caster.player.team.canSeeStarcraftUnit(target, caster, destination)
  ) {
    return false;
  }

  const friendly = target.player.team === caster.player.team;
  return targets === "enemy"
    ? !friendly
    : friendly && target.getStarcraftStats()?.classification === "biological";
}

function inRange(origin: Position, target: Position, range: readonly [number, number]) {
  const distance = getDistance(origin, target);
  return distance >= range[0] && distance <= range[1];
}

export function starcraftAbilityTargetPositions(
  caster: UnitWrapper,
  path: Path,
  id: ActiveAbilityId,
) {
  const ready = readyAbility(caster, id, path);
  const destination = getFinalPositionSafe(path);

  if (ready?.ability.type === "areaDamage") {
    const { range } = ready.ability;
    const { map } = caster.match;
    const targets: Position[] = [];

    for (let y = destination[1] - range[1]; y <= destination[1] + range[1]; y++) {
      for (let x = destination[0] - range[1]; x <= destination[0] + range[1]; x++) {
        const position: Position = [x, y];

        if (!map.isOutOfBounds(position) && inRange(destination, position, range)) {
          targets.push(position);
        }
      }
    }

    return targets;
  }

  if (ready?.ability.type !== "heal" && ready?.ability.type !== "damage") {
    return [];
  }

  const { range, targets } = ready.ability;
  return caster.match.units
    .filter(
      (unit) =>
        inRange(destination, unit.data.position, range) &&
        matchesUnitTarget(caster, destination, unit, targets),
    )
    .map((unit) => unit.data.position);
}

export function getStarcraftAbilityOptions(caster: UnitWrapper, path: Path) {
  return activeAbilities.flatMap((id) => {
    const ready = readyAbility(caster, id, path);

    if (
      ready === undefined ||
      (isTargetedAbility(id) && starcraftAbilityTargetPositions(caster, path, id).length === 0)
    ) {
      return [];
    }

    return [{ id, cost: ready.cost }];
  });
}

function strafeTargets(caster: UnitWrapper, path: Path, radius: number) {
  return caster.match.units.filter(
    (unit) =>
      unit.player.team !== caster.player.team &&
      unit.getStarcraftStats()?.movementType === "air" &&
      !unit.isStarcraftCloaked() &&
      path.some((position) => getDistance(unit.data.position, position) <= radius),
  );
}

export function visibleStrafeTargets(caster: UnitWrapper, path: Path): Position[] {
  const ready = readyAbility(caster, "strafe", path);

  if (ready?.ability.type !== "pathDamage") {
    return [];
  }

  return strafeTargets(caster, path, ready.ability.radius)
    .filter((unit) => caster.player.team.canSeeStarcraftUnit(unit))
    .map((unit) => unit.data.position);
}

export function prepareStarcraftAbility(
  caster: UnitWrapper,
  path: Path,
  action: StarcraftAbilityAction,
): StarcraftAbilityEvent {
  const { abilityId, target } = action;
  const ready = readyAbility(caster, abilityId, path);

  if (ready === undefined || isTargetedAbility(abilityId) !== (target !== undefined)) {
    throw new DispatchableError("This ability is unavailable");
  }

  const { ability, cost } = ready;
  const destination = getFinalPositionSafe(path);
  const energy = caster.getEnergy();
  const event: StarcraftAbilityEvent = {
    ...action,
    chargeMeter: true,
    chargePerStar: powerMeterRules.initialChargePerStar,
    ...(cost === 0 || energy === null ? {} : { energy: energy - cost }),
    affected: [],
  };

  const damage = (unit: UnitWrapper, amount: number, nonlethal: boolean) => {
    const previous = unit.getHP();
    const hp = Math.max(nonlethal ? 1 : 0, previous - amount);
    event.affected.push({
      position: unit === caster ? destination : unit.data.position,
      hp,
      damage: previous - hp,
    });
  };

  if (ability.type === "toggleCloak") {
    return { ...event, cloaked: abilityId === "cloak" };
  }

  if (ability.type === "pathDamage") {
    for (const unit of strafeTargets(caster, path, ability.radius)) {
      damage(unit, ability.damage, ability.nonlethal);
    }

    return event;
  }

  if (
    target === undefined ||
    !("range" in ability) ||
    caster.match.map.isOutOfBounds(target) ||
    !inRange(destination, target, ability.range)
  ) {
    throw new DispatchableError("Invalid ability target");
  }

  if (ability.type === "areaDamage") {
    for (const unit of caster.match.units) {
      const position = unit === caster ? destination : unit.data.position;

      if (getDistance(position, target) <= 1) {
        damage(unit, ability.damage, ability.nonlethal);
      }
    }

    return event;
  }

  const unit = caster.match.getUnit(target);

  if (unit === undefined || !matchesUnitTarget(caster, destination, unit, ability.targets)) {
    throw new DispatchableError("Invalid ability target");
  }

  if (ability.type === "heal") {
    event.affected.push({
      position: unit.data.position,
      hp: Math.min(unitMaxHP, unit.getHP() + ability.healing),
    });
  } else {
    damage(unit, ability.damage, ability.nonlethal);

    if (event.affected[0].hp === 0 && unit.player.getUnits().length === 1) {
      event.eliminatedSlot = unit.data.playerSlot;
    }
  }

  return event;
}

export function recoverStarcraftEnergy(unit: UnitWrapper) {
  const cloak = unit.getStarcraftAbility("cloak");
  const energy = unit.getEnergy();

  if (unit.isStarcraftCloaked() && cloak?.type === "toggleCloak" && energy !== null) {
    if (energy >= cloak.upkeep) {
      unit.setStarcraftEnergy(energy - cloak.upkeep);
      return;
    }

    unit.setStarcraftCloaked(false);
  }

  unit.regenerateStarcraftEnergy();
}
