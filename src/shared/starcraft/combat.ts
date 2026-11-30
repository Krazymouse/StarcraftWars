import { getDistance, isSamePosition, type Position } from "shared/schemas/position";
import type { UnitWrapper } from "shared/wrappers/unit";
import { getBaseDamage } from "./damage-matrix";
import { getStarcraftDefenseStars } from "./map-tiles";
import { getStarcraftPowerAttackBonus, getStarcraftPowerDefenseBonus } from "./powers";
import { isStarcraftUnitId, unitBaseAttack } from "./unit-registry";

export function getStarcraftWeapon(unit: UnitWrapper) {
  const stats = unit.getStarcraftStats();

  if (stats?.range == null || (stats.ammo !== null && (unit.getAmmo() ?? 0) <= 0)) {
    return undefined;
  }

  return { range: stats.range, mobileAttack: stats.mobileAttack };
}

function weaponDamage(
  attacker: UnitWrapper,
  defender: UnitWrapper,
  distance: number,
  moved: boolean,
): number | null {
  const attackerId = attacker.data.type;
  const defenderId = defender.data.type;
  const weapon = getStarcraftWeapon(attacker);

  if (!isStarcraftUnitId(attackerId) || !isStarcraftUnitId(defenderId) || weapon === undefined) {
    return null;
  }

  const { range, mobileAttack } = weapon;

  if (distance < range[0] || distance > range[1] || (moved && !mobileAttack)) {
    return null;
  }

  return getBaseDamage(attackerId, defenderId);
}

function openingDamage(attacker: UnitWrapper, from: Position, defender: UnitWrapper) {
  if (attacker.player.team === defender.player.team) {
    return null;
  }

  const base = weaponDamage(
    attacker,
    defender,
    getDistance(from, defender.data.position),
    !isSamePosition(attacker.data.position, from),
  );

  if (
    base === null ||
    !attacker.player.team.canSeeStarcraftUnit(defender) ||
    !attacker.player.team.canSeeStarcraftUnit(defender, attacker, from)
  ) {
    return null;
  }

  return base;
}

export function canStarcraftAttack(attacker: UnitWrapper, from: Position, defender: UnitWrapper) {
  return openingDamage(attacker, from, defender) !== null;
}

/** HP and damage are internal 0–100 values. Luck is in percentage points. */
export function getEffectiveStarcraftDefense(defense: number, stars: number, hp: number) {
  return Math.min(190, defense + stars * Math.ceil(hp / 10));
}

export function starcraftDamage(
  base: number,
  attackerHP: number,
  defenderHP: number,
  defense: number,
  stars: number,
  luck: number,
  attack = unitBaseAttack,
): number {
  const effectiveDefense = getEffectiveStarcraftDefense(defense, stars, defenderHP);
  return Math.max(
    1,
    Math.floor(
      ((base * attack + luck * 100) * Math.ceil(attackerHP / 10) * (200 - effectiveDefense)) /
        100000,
    ),
  );
}

function hit(
  base: number,
  attacker: UnitWrapper,
  attackerHP: number,
  defender: UnitWrapper,
  defenderPosition: Position,
  luck: number,
) {
  const unit = defender.getStarcraftStats();

  if (unit === undefined) {
    throw new Error("StarCraft combat requires a StarCraft defender");
  }

  const stars =
    unit.movementType === "air"
      ? 0
      : getStarcraftDefenseStars(defender.match.getTile(defenderPosition).type);
  return Math.min(
    defender.getHP(),
    starcraftDamage(
      base,
      attackerHP,
      defender.getHP(),
      unit.defense + getStarcraftPowerDefenseBonus(defender.player),
      stars,
      luck,
      unitBaseAttack + getStarcraftPowerAttackBonus(attacker.player),
    ),
  );
}

export function getStarcraftCombatOutcome(
  attacker: UnitWrapper,
  from: Position,
  defender: UnitWrapper,
  attackLuck: number,
  counterLuck: number,
) {
  const distance = getDistance(from, defender.data.position);
  const base = openingDamage(attacker, from, defender);

  if (base === null) {
    return null;
  }

  const damage = hit(
    base,
    attacker,
    attacker.getHP(),
    defender,
    defender.data.position,
    attackLuck,
  );
  const remainingHP = defender.getHP() - damage;
  const counterBase = weaponDamage(defender, attacker, distance, false);
  const counterDamage =
    remainingHP > 0 &&
    counterBase !== null &&
    (!attacker.isStarcraftCloaked() ||
      defender.player.team.canSeeStarcraftUnit(attacker, attacker, from))
      ? hit(counterBase, defender, remainingHP, attacker, from, counterLuck)
      : null;

  return { damage, counterDamage };
}

export function getStarcraftForecast(attacker: UnitWrapper, from: Position, defender: UnitWrapper) {
  const strongestAttack = getStarcraftCombatOutcome(attacker, from, defender, 9, 0);
  const weakestAttack = getStarcraftCombatOutcome(attacker, from, defender, 0, 9);

  if (strongestAttack === null || weakestAttack === null) {
    return null;
  }

  return {
    attackerDamage: { min: weakestAttack.damage, max: strongestAttack.damage },
    defenderDamage: {
      min: strongestAttack.counterDamage ?? 0,
      max: weakestAttack.counterDamage ?? 0,
    },
  };
}
