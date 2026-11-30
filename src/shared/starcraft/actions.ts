import { powerMeterRules, legacyPowerChargePerStar } from "./commanders";
import { DispatchableError } from "shared/DispatchedError";
import { applyPassTurnEvent } from "shared/match-logic/events/handlers/passTurn";
import type { MoveAction } from "shared/schemas/action";
import { getFinalPositionSafe } from "shared/schemas/position";
import type {
  AbilityEvent,
  AttackEvent,
  MoveEventWithoutSubEvent,
  SubEvent,
  StarcraftAbilityEvent,
  Turn,
} from "shared/types/events";
import type { MatchWrapper } from "shared/wrappers/match";
import { prepareStarcraftAbility } from "./active-abilities";
import { getStarcraftCombatOutcome } from "./combat";
import { getStarcraftTurn } from "./crystals";
import { chargeStarcraftDamage } from "./powers";
import { research } from "./research";
import { canStarcraftCapture, getStarcraftCaptureRemaining } from "./logistics";

export function prepareStarcraftSubEvent(
  match: MatchWrapper,
  move: MoveEventWithoutSubEvent,
  action: MoveAction,
): SubEvent {
  const attacker = match.getUnitOrThrow(move.path[0]);
  const destination = getFinalPositionSafe(move.path);
  const { subAction } = action;

  if (move.trap || subAction.type === "wait") {
    return { type: "wait" };
  }

  if (move.starcraftJoin !== undefined) {
    throw new DispatchableError("Joining uses the unit's action");
  }

  if (subAction.type === "starcraftAbility") {
    return prepareStarcraftAbility(attacker, move.path, subAction);
  }

  if (subAction.type === "ability" && canStarcraftCapture(attacker, destination)) {
    const remaining = getStarcraftCaptureRemaining(attacker, destination);
    const tile = match.getTile(destination);
    const eliminatedSlot =
      remaining === 0 && tile.type === "hq" && tile.playerSlot >= 0 ? tile.playerSlot : undefined;
    return {
      type: "ability",
      starcraftCapture: { remaining, ...(eliminatedSlot === undefined ? {} : { eliminatedSlot }) },
    };
  }

  if (subAction.type === "attack") {
    if (match.map.isOutOfBounds(subAction.defenderPosition)) {
      throw new DispatchableError("Cannot attack that target");
    }

    const defender = match.getUnit(subAction.defenderPosition);
    const attackLuck = Math.floor(Math.random() * 10);
    const counterLuck = Math.floor(Math.random() * 10);
    const outcome =
      defender === undefined
        ? null
        : getStarcraftCombatOutcome(attacker, destination, defender, attackLuck, counterLuck);

    if (defender !== undefined && outcome !== null) {
      const defenderHP = defender.getHP() - outcome.damage;
      const attackerHP =
        outcome.counterDamage === null ? undefined : attacker.getHP() - outcome.counterDamage;
      const defeated = defenderHP === 0 ? defender : attackerHP === 0 ? attacker : undefined;
      const eliminatedSlot =
        defeated?.player.getUnits().length === 1 ? defeated.data.playerSlot : undefined;
      const nextPlayer =
        eliminatedSlot === attacker.data.playerSlot &&
        !isStarcraftFinalElimination(match, eliminatedSlot)
          ? attacker.player.getNextAlivePlayer()
          : null;

      return {
        ...subAction,
        defenderHP,
        ...(attackerHP === undefined ? {} : { attackerHP }),
        starcraft: {
          attackLuck,
          chargeMeter: true,
          chargePerStar: powerMeterRules.initialChargePerStar,
          ...(attackerHP === undefined ? {} : { counterLuck }),
          ...(eliminatedSlot === undefined ? {} : { eliminatedSlot }),
          ...(defenderHP > 0 &&
          attacker.data.type === research.R007.effect.unit &&
          attacker.player.data.research?.includes("R007") === true
            ? { concuss: true }
            : {}),
          ...(nextPlayer === null ? {} : { handoff: getStarcraftTurn(nextPlayer, eliminatedSlot) }),
        },
      };
    }

    throw new DispatchableError("Cannot attack that target");
  }

  throw new DispatchableError("This StarCraft unit cannot perform that action");
}

export function applyStarcraftAttack(
  match: MatchWrapper,
  event: AttackEvent,
  move: MoveEventWithoutSubEvent,
) {
  const attacker = match.getUnitOrThrow(getFinalPositionSafe(move.path));
  const defender = match.getUnitOrThrow(event.defenderPosition);

  if (event.starcraft?.chargeMeter) {
    chargeStarcraftDamage(
      attacker,
      defender,
      defender.getHP() - event.defenderHP,
      event.starcraft.chargePerStar ?? legacyPowerChargePerStar,
    );

    if (event.attackerHP !== undefined) {
      chargeStarcraftDamage(
        defender,
        attacker,
        attacker.getHP() - event.attackerHP,
        event.starcraft.chargePerStar ?? legacyPowerChargePerStar,
      );
    }
  }

  attacker.useOneAmmo();
  defender.setHp(event.defenderHP);

  if (event.starcraft?.concuss === true) {
    Object.assign(defender.data, { concussed: true });
  }

  if (event.attackerHP !== undefined) {
    defender.useOneAmmo();
    attacker.setHp(event.attackerHP);
  }

  if (event.starcraft?.eliminatedSlot !== undefined) {
    const handoff = event.starcraft.handoff ?? {
      newWeather: null,
      starcraftEnergyRecovery: event.starcraft.energyRecoveryOnHandoff,
      starcraftCloakUpkeep: event.starcraft.cloakUpkeepOnHandoff,
    };
    eliminateStarcraftPlayer(match, event.starcraft.eliminatedSlot, "routed", handoff);
  }
}

export function applyStarcraftSpecialAbility(
  match: MatchWrapper,
  event: StarcraftAbilityEvent,
  move: MoveEventWithoutSubEvent,
) {
  const caster = match.getUnitOrThrow(getFinalPositionSafe(move.path));

  if (event.energy !== undefined) {
    caster.setStarcraftEnergy(event.energy);
  }

  if (event.cloaked !== undefined) {
    caster.setStarcraftCloaked(event.cloaked);
  }

  for (const { position, hp, damage } of event.affected) {
    const target = match.getUnitOrThrow(position);

    if (event.chargeMeter && damage !== undefined) {
      chargeStarcraftDamage(
        caster,
        target,
        damage,
        event.chargePerStar ?? legacyPowerChargePerStar,
      );
    }

    target.setHp(hp);
  }

  if (event.eliminatedSlot !== undefined) {
    eliminateStarcraftPlayer(match, event.eliminatedSlot, "routed");
  }
}

export function applyStarcraftCapture(
  match: MatchWrapper,
  event: AbilityEvent,
  move: MoveEventWithoutSubEvent,
) {
  const capture = event.starcraftCapture;
  const position = getFinalPositionSafe(move.path);
  const unit = match.getUnitOrThrow(position);

  if (capture === undefined) {
    throw new Error("Missing StarCraft capture outcome");
  }

  if (capture.remaining > 0) {
    Object.assign(unit.data, { currentCapturePoints: capture.remaining });
    return;
  }

  const tile = match.getTile(position);

  if (!("playerSlot" in tile) || !("position" in tile)) {
    throw new Error("Capture event requires a mutable property");
  }

  tile.playerSlot = unit.data.playerSlot;

  if ("currentCapturePoints" in unit.data) {
    delete unit.data.currentCapturePoints;
  }

  if (capture.eliminatedSlot !== undefined) {
    eliminateStarcraftPlayer(match, capture.eliminatedSlot, "captured");
  } else if (match.isFogOfWar()) {
    match.refreshStarcraftVision();
  }
}

export function isStarcraftFinalElimination(match: MatchWrapper, slot: number): boolean {
  return (
    match.teams.filter((team) =>
      team.players.some(({ data }) => data.slot !== slot && data.status === "alive"),
    ).length <= 1
  );
}

function eliminateStarcraftPlayer(
  match: MatchWrapper,
  slot: number,
  reason: "routed" | "captured",
  handoff: Turn = { newWeather: null },
) {
  const player = match.getPlayerBySlot(slot);

  if (player === undefined) {
    throw new Error("Elimination event requires a player");
  }

  player.data.status = reason;
  player.data.COPowerState = "no-power";
  delete player.data.starcraftScan;

  for (const unit of player.getUnits()) {
    unit.remove();
  }

  for (const tile of match.changeableTiles) {
    if ("playerSlot" in tile && tile.playerSlot === slot) {
      tile.playerSlot = -1;
    }
  }

  if (match.isFogOfWar()) {
    match.refreshStarcraftVision();
  }

  if (isStarcraftFinalElimination(match, slot)) {
    match.status = "finished";
  } else if (player.data.hasCurrentTurn === true) {
    applyPassTurnEvent(match, {
      type: "passTurn",
      turns: [handoff],
    });
  }
}
