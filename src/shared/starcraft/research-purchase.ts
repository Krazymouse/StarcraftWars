import { DispatchableError } from "shared/DispatchedError";
import type { ResearchAction } from "shared/schemas/action";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { Position } from "shared/schemas/position";
import type { ResearchEvent } from "shared/types/events";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import { research, researchIds } from "./research";

export function ownsResearchLab(player: PlayerInMatchWrapper, position: Position): boolean {
  const { match } = player;

  if (!match.isStarcraft() || match.map.isOutOfBounds(position)) {
    return false;
  }

  const tile = match.getTile(position);
  return tile.type === "lab" && player.owns(tile);
}

export function getResearchOptions(player: PlayerInMatchWrapper) {
  const { coId, research: purchased } = player.data;

  if (coId.version !== starcraftRuleset) {
    return [];
  }

  return researchIds
    .filter((id) => research[id].commander === coId.name)
    .map((id) => ({ id, ...research[id], purchased: purchased?.includes(id) === true }));
}

export function prepareResearchPurchase(
  match: MatchWrapper,
  action: ResearchAction,
): ResearchEvent {
  if (!match.isStarcraft() || match.status !== "playing") {
    throw new DispatchableError("Research requires an active StarCraft match");
  }

  const player = match.getCurrentTurnPlayer();
  const { coId, research: purchased, funds, slot, status } = player.data;
  const upgrade = research[action.researchId];

  if (status !== "alive" || !ownsResearchLab(player, action.position)) {
    throw new DispatchableError("Choose a Research Lab you own");
  }

  if (coId.version !== starcraftRuleset || upgrade.commander !== coId.name) {
    throw new DispatchableError("This upgrade is unavailable to your commander");
  }

  if (purchased?.includes(action.researchId) === true) {
    throw new DispatchableError("This upgrade is already researched");
  }

  if (funds < upgrade.cost) {
    throw new DispatchableError("Not enough minerals for this upgrade");
  }

  return {
    type: "research",
    position: action.position,
    researchId: action.researchId,
    playerSlot: slot,
    cost: upgrade.cost,
  };
}

export function applyResearchPurchase(match: MatchWrapper, event: ResearchEvent) {
  const player = match.getPlayerBySlot(event.playerSlot);

  if (player === undefined) {
    throw new Error("A research event requires a player");
  }

  if (player.data.research?.includes(event.researchId) === true) {
    return;
  }

  player.data.funds -= event.cost;
  player.data.research = [...(player.data.research ?? []), event.researchId];
}
