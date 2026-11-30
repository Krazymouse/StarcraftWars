import { DispatchableError } from "shared/DispatchedError";
import { applyBuildEvent } from "shared/match-logic/events/handlers/build";
import type { COPowerAction, StarcraftDeployAction } from "shared/schemas/action";
import { starcraftRuleset } from "shared/schemas/game-version";
import { getNeighbourPositions, type Position } from "shared/schemas/position";
import type { COPowerEvent, StarcraftDeployEvent } from "shared/types/events";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { UnitWrapper } from "shared/wrappers/unit";
import { commanders, powerMeterRules } from "./commanders";
import { getStarcraftMovementCost } from "./map-tiles";
import { unitMaxHP, units } from "./unit-registry";

export function getStarcraftPower(player: PlayerInMatchWrapper, isSuper: boolean) {
  const { coId } = player.data;

  if (coId.version !== starcraftRuleset) {
    return undefined;
  }

  const power = commanders[coId.name][isSuper ? "superPower" : "normalPower"];
  return { ...power, cost: power.stars * player.getPowerStarCost() };
}

export function chargeStarcraftDamage(
  attacker: UnitWrapper,
  target: UnitWrapper,
  damage: number,
  chargePerStar: number,
) {
  if (damage <= 0 || attacker.player.team === target.player.team) {
    return;
  }

  const lostValue = (damage * target.getBuildCost()) / unitMaxHP;
  attacker.player.gainPowerCharge(
    (lostValue * powerMeterRules.dealtDamageChargePercent) / 100,
    chargePerStar,
  );
  target.player.gainPowerCharge(
    (lostValue * powerMeterRules.receivedDamageChargePercent) / 100,
    chargePerStar,
  );
}

function hasActivePower(player: PlayerInMatchWrapper) {
  return player.data.status === "alive" && player.data.COPowerState !== "no-power";
}

export function getStarcraftPowerAttackBonus(player: PlayerInMatchWrapper) {
  return hasActivePower(player) ? powerMeterRules.ownerAttackBonus : 0;
}

export function getStarcraftPowerDefenseBonus(player: PlayerInMatchWrapper) {
  let bonus = hasActivePower(player) ? powerMeterRules.ownerDefenseBonus : 0;

  for (const ally of player.team.players) {
    if (ally.data.status === "alive" && ally.data.COPowerState === "super-co-power") {
      const effect = getStarcraftPower(ally, true)?.effect;

      if (effect?.type === "alliedDefense") {
        bonus += effect.defenseBonus;
      }
    }
  }

  return bonus;
}

export function getPowerCross(center: Position) {
  return [center, ...getNeighbourPositions(center)];
}

function getScanCenter(player: PlayerInMatchWrapper, sideLength: number): Position {
  const { width, height } = player.match.map;
  const radius = Math.floor(sideLength / 2);
  const firstX = Math.min(radius, Math.floor(width / 2));
  const firstY = Math.min(radius, Math.floor(height / 2));
  const lastX = Math.max(firstX, width - 1 - radius);
  const lastY = Math.max(firstY, height - 1 - radius);
  const valueByPosition = new Map<number, number>();

  for (const unit of player.team.getEnemyUnits()) {
    const [x, y] = unit.data.position;

    if (!unit.isStarcraftCloaked() || player.team.canSeeStarcraftUnit(unit)) {
      valueByPosition.set(y * width + x, unit.getBuildCost() * unit.getHP());
    }
  }

  let center: Position = [firstX, firstY];
  let highest = -1;

  for (let y = firstY; y <= lastY; y++) {
    for (let x = firstX; x <= lastX; x++) {
      let score = 0;

      for (let row = Math.max(0, y - radius); row <= Math.min(y + radius, height - 1); row++) {
        for (let col = Math.max(0, x - radius); col <= Math.min(x + radius, width - 1); col++) {
          score += valueByPosition.get(row * width + col) ?? 0;
        }
      }

      if (score > highest) {
        center = [x, y];
        highest = score;
      }
    }
  }

  return center;
}

export function prepareStarcraftPower(
  player: PlayerInMatchWrapper,
  action: COPowerAction,
): COPowerEvent {
  const power = getStarcraftPower(player, action.isSuper);
  const { match } = player;

  if (
    power === undefined ||
    match.status !== "playing" ||
    player.data.status !== "alive" ||
    player.data.COPowerState !== "no-power"
  ) {
    throw new DispatchableError("This commander power is unavailable");
  }

  if (power.cost > player.data.powerMeter) {
    throw new DispatchableError("Not enough power charge");
  }

  const { effect } = power;
  const { target } = action;
  type Outcome = NonNullable<COPowerEvent["starcraft"]>["effect"];
  let outcome: Outcome;

  if (effect.type === "strike") {
    if (target === undefined || match.map.isOutOfBounds(target)) {
      throw new DispatchableError("Choose an Orbital Strike target on the map");
    }

    const targets = getPowerCross(target)
      .filter((position) => !match.map.isOutOfBounds(position))
      .map((position) => match.getUnit(position));
    outcome = {
      type: effect.type,
      units: targets.flatMap((unit) =>
        unit === undefined || unit.player.team === player.team
          ? []
          : [{ position: unit.data.position, hp: Math.max(1, unit.getHP() - effect.damage) }],
      ),
    };
  } else {
    if (target !== undefined) {
      throw new DispatchableError("This power activates without a target");
    }

    switch (effect.type) {
      case "refresh":
        outcome = {
          type: effect.type,
          units: player
            .getUnits()
            .filter((unit) => effect.units.some((type) => type === unit.data.type))
            .filter((unit) => unit.getHP() > effect.hpCost)
            .map((unit) => ({ position: unit.data.position, hp: unit.getHP() - effect.hpCost })),
        };
        break;
      case "scanAndDeploy":
        outcome = {
          type: effect.type,
          center: getScanCenter(player, effect.scanSideLength),
          sideLength: effect.scanSideLength,
        };
        break;
      case "alliedDefense":
        outcome = { type: effect.type };
        break;
    }
  }

  return {
    type: "coPower",
    isSuper: action.isSuper,
    ...(target === undefined ? {} : { target }),
    starcraft: { cost: power.cost, effect: outcome },
  };
}

export function applyStarcraftPower(player: PlayerInMatchWrapper, event: COPowerEvent) {
  if (event.starcraft === undefined) {
    throw new Error("Missing StarCraft power outcome");
  }

  player.data.powerMeter -= event.starcraft.cost;
  player.data.timesPowerUsed++;
  player.data.COPowerState = event.isSuper ? "super-co-power" : "co-power";
  const { effect } = event.starcraft;

  if (effect.type === "scanAndDeploy") {
    player.data.starcraftScan = {
      center: effect.center,
      sideLength: effect.sideLength,
      awaitingDeployment: true,
    };
  } else if ("units" in effect) {
    for (const { position, hp } of effect.units) {
      const unit = player.match.getUnitOrThrow(position);
      unit.setHp(hp);

      if (effect.type === "refresh") {
        unit.data.isReady = true;
      }
    }
  }
}

export function canChooseDeploymentCenter(player: PlayerInMatchWrapper, center: Position) {
  return !player.match.map.isOutOfBounds(center) && player.team.isPositionVisible(center);
}

export function prepareStarcraftDeployment(
  player: PlayerInMatchWrapper,
  action: StarcraftDeployAction,
): StarcraftDeployEvent {
  const effect = getStarcraftPower(player, true)?.effect;
  const { match } = player;
  const { target } = action;

  if (effect?.type !== "scanAndDeploy" || player.data.starcraftScan?.awaitingDeployment !== true) {
    throw new DispatchableError("No Orbital Command deployment is pending");
  }

  if (target !== undefined && !canChooseDeploymentCenter(player, target)) {
    throw new DispatchableError("Choose a visible deployment center");
  }

  const available = match.rules.bannedUnitTypes.includes(effect.unit)
    ? 0
    : Math.max(0, match.rules.unitCapPerPlayer - player.getUnits().length);
  const movement = units[effect.unit].movementType;
  const positions =
    target === undefined
      ? []
      : getPowerCross(target)
          .filter(
            (position) =>
              !match.map.isOutOfBounds(position) &&
              getStarcraftMovementCost(movement, match.getTile(position).type) !== null &&
              match.getUnit(position) === undefined,
          )
          .slice(0, available);
  return {
    type: "starcraftDeploy",
    ...(target === undefined ? {} : { target }),
    unitType: effect.unit,
    positions,
  };
}

export function applyStarcraftDeployment(
  player: PlayerInMatchWrapper,
  event: StarcraftDeployEvent,
) {
  const scan = player.data.starcraftScan;

  if (scan === undefined || !scan.awaitingDeployment) {
    throw new Error("Deployment event requires an active scan");
  }

  for (const position of event.positions) {
    const unit = applyBuildEvent(player.match, {
      type: "build",
      position,
      unitType: event.unitType,
      cost: 0,
    });
    unit.data.isReady = true;
  }

  scan.awaitingDeployment = false;
}
