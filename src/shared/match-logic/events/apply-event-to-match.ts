import { DispatchableError } from "shared/DispatchedError";
import { getFinalPositionSafe } from "shared/schemas/position";
import { applyResearchPurchase } from "shared/starcraft/research-purchase";
import { applyStarcraftDeployment } from "shared/starcraft/powers";
import {
  applyStarcraftAttack,
  applyStarcraftCapture,
  applyStarcraftSpecialAbility,
} from "shared/starcraft/actions";
import type { MatchWrapper } from "shared/wrappers/match";
import type { MainEventsWithoutSubEvents, MoveEventWithSubEvent } from "../../types/events";
import { applyAbilityEvent } from "./handlers/ability";
import { applyAttackEvent } from "./handlers/attack/applyAttackEvent";
import { applyBuildEvent } from "./handlers/build";
import { applyCOPowerEvent } from "./handlers/coPower";
import { applyDeleteEvent } from "./handlers/delete";
import { applyLaunchMissileEvent } from "./handlers/launchMissile";
import { applyMatchStartEvent } from "./handlers/match-start";
import { applyMoveEvent } from "./handlers/move";
import { applyPassTurnEvent } from "./handlers/passTurn";
import { applySurrenderEvent } from "./handlers/surrender";
import { applyRepairEvent } from "./handlers/repair";
import { applyUnloadNoWaitEvent } from "./handlers/unload/unloadNoWait";
import { applyUnloadWaitEvent } from "./handlers/unload/unloadWait";

export const applyMainEventToMatch = (
  match: MatchWrapper,
  event: MainEventsWithoutSubEvents,
): void => {
  switch (event.type) {
    case "surrender":
      applySurrenderEvent(match, event);
      break;
    case "matchEnd":
      match.status = "finished";
      match.result = {
        reason: event.reason ?? "completed",
        winningTeamPlayerIds: event.winningTeamPlayerIds,
      };
      break;
    case "research": {
      applyResearchPurchase(match, event);
      break;
    }
    case "build": {
      applyBuildEvent(match, event);
      break;
    }
    case "delete": {
      applyDeleteEvent(match, event);
      break;
    }
    case "move": {
      applyMoveEvent(match, event);
      break;
    }
    case "unloadNoWait": {
      applyUnloadNoWaitEvent(match, event);
      break;
    }
    case "coPower": {
      applyCOPowerEvent(match, event);
      break;
    }
    case "starcraftDeploy": {
      applyStarcraftDeployment(match.getCurrentTurnPlayer(), event);
      break;
    }
    case "passTurn": {
      applyPassTurnEvent(match, event);
      break;
    }
    case "matchStart": {
      applyMatchStartEvent(match);
      break;
    }
    default: {
      throw new DispatchableError(`Can't apply main event type ${event.type}`);
    }
  }
};

export const applySubEventToMatch = (match: MatchWrapper, move: MoveEventWithSubEvent) => {
  const { subEvent, path } = move;
  const fromPosition = getFinalPositionSafe(path);

  if (match.isStarcraft()) {
    if (subEvent.type === "attack") {
      applyStarcraftAttack(match, subEvent, move);
    } else if (subEvent.type === "ability") {
      applyStarcraftCapture(match, subEvent, move);
    } else if (subEvent.type === "starcraftAbility") {
      applyStarcraftSpecialAbility(match, subEvent, move);
    }

    return;
  }

  switch (subEvent.type) {
    case "wait": {
      break;
    }
    case "attack": {
      applyAttackEvent(match, subEvent, fromPosition);
      break;
    }
    case "ability": {
      applyAbilityEvent(match, subEvent, fromPosition);
      break;
    }
    case "unloadWait": {
      applyUnloadWaitEvent(match, subEvent, fromPosition);
      break;
    }
    case "repair": {
      applyRepairEvent(match, subEvent, fromPosition);
      break;
    }
    case "launchMissile": {
      applyLaunchMissileEvent(match, subEvent, fromPosition);
      break;
    }
  }
};
