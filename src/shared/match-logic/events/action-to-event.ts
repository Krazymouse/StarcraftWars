import { DispatchableError } from "shared/DispatchedError";
import type { MainAction, MoveAction } from "shared/schemas/action";
import { getFinalPositionSafe } from "shared/schemas/position";
import { prepareResearchPurchase } from "shared/starcraft/research-purchase";
import { prepareStarcraftSubEvent } from "shared/starcraft/actions";
import { prepareStarcraftDeployment } from "shared/starcraft/powers";
import type {
  MainEventsWithoutSubEvents,
  MainEventWithSubEvents,
  SubEvent,
} from "shared/types/events";
import type { MatchWrapper } from "shared/wrappers/match";
import { abilityActionToEvent } from "./handlers/ability";
import { attackActionToEvent } from "./handlers/attack/attackActionToEvent";
import { buildActionToEvent } from "./handlers/build";
import { coPowerActionToEvent } from "./handlers/coPower";
import { deleteActionToEvent } from "./handlers/delete";
import { launchMissileActionToEvent } from "./handlers/launchMissile";
import { moveActionToEvent } from "./handlers/move";
import { passTurnActionToEvent } from "./handlers/passTurn";
import { repairActionToEvent } from "./handlers/repair";
import { unloadNoWaitActionToEvent } from "./handlers/unload/unloadNoWait";
import { unloadWaitActionToEvent } from "./handlers/unload/unloadWait";

export const validateMainActionAndToEvent = (
  match: MatchWrapper,
  action: MainAction,
): MainEventsWithoutSubEvents => {
  if (
    !match.isStarcraft() &&
    (action.type === "starcraftDeploy" ||
      (action.type === "move" && action.subAction.type === "starcraftAbility"))
  ) {
    throw new DispatchableError("This action requires StarCraft rules");
  }

  if (
    match.isStarcraft() &&
    action.type !== "build" &&
    action.type !== "research" &&
    action.type !== "passTurn" &&
    action.type !== "coPower" &&
    action.type !== "starcraftDeploy" &&
    !(
      action.type === "move" &&
      ["wait", "attack", "ability", "starcraftAbility"].includes(action.subAction.type)
    )
  ) {
    throw new DispatchableError("This action is unavailable for StarCraft");
  }

  if (
    match.isStarcraft() &&
    match.getCurrentTurnPlayer().data.starcraftScan?.awaitingDeployment === true &&
    action.type !== "starcraftDeploy"
  ) {
    throw new DispatchableError("Choose or skip the pending Orbital Command deployment");
  }

  switch (action.type) {
    case "research":
      return prepareResearchPurchase(match, action);
    case "build":
      return buildActionToEvent(match, action);
    case "delete":
      return deleteActionToEvent(match, action);
    case "unloadNoWait":
      return unloadNoWaitActionToEvent(match, action);
    case "move":
      return moveActionToEvent(match, action);
    case "coPower":
      return coPowerActionToEvent(match, action);
    case "starcraftDeploy":
      return prepareStarcraftDeployment(match.getCurrentTurnPlayer(), action);
    case "passTurn":
      return passTurnActionToEvent(match, action);
    default:
      /** this would only run for bad data from DB because of zod when validating user data */
      throw new DispatchableError(`Can't handle action type ${(action as MainAction).type}`);
  }
};

export const validateSubActionAndToEvent = (
  match: MatchWrapper,
  { subAction, path }: MoveAction,
): SubEvent => {
  const unitPosition = getFinalPositionSafe(path);

  switch (subAction.type) {
    case "attack":
      return attackActionToEvent(
        match,
        subAction,
        unitPosition,
        path.length > 1,
        { goodLuck: Math.random(), badLuck: Math.random() },
        { goodLuck: Math.random(), badLuck: Math.random() },
      );
    case "ability":
      return abilityActionToEvent(match, subAction, unitPosition);
    case "unloadWait":
      return unloadWaitActionToEvent(match, subAction, unitPosition);
    case "repair":
      return repairActionToEvent(match, subAction, unitPosition);
    case "launchMissile":
      return launchMissileActionToEvent(match, subAction, unitPosition);
    case "wait":
      return { type: "wait" };
    case "starcraftAbility":
      throw new DispatchableError("StarCraft abilities require pre-move validation");
  }
};

export function prepareStarcraftAction(
  match: MatchWrapper,
  action: MainAction,
): MainEventWithSubEvents {
  const event = validateMainActionAndToEvent(match, action);

  if (event.type !== "move") {
    return event;
  }

  if (action.type !== "move") {
    throw new Error("Move event requires a move action");
  }

  return { ...event, subEvent: prepareStarcraftSubEvent(match, event, action) };
}
