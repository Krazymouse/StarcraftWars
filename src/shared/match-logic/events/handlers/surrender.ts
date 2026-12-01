import { DispatchableError } from "shared/DispatchedError";
import { applyPassTurnEvent } from "shared/match-logic/events/handlers/passTurn";
import { getStarcraftTurn } from "shared/starcraft/crystals";
import type { SurrenderEvent } from "shared/types/events";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";

export function createSurrenderEvent(player: PlayerInMatchWrapper): SurrenderEvent {
  const { match } = player;
  const slot = player.data.slot;
  const teams = match.teams
    .map((team) => team.players.filter(({ data }) => data.status === "alive" && data.slot !== slot))
    .filter((members) => members.length > 0);
  const winners = teams.length <= 1 ? (teams[0] ?? []).map(({ data }) => data.id) : undefined;
  const next =
    winners === undefined && player.data.hasCurrentTurn === true
      ? player.getNextAlivePlayer()
      : null;
  const handoff =
    next === null
      ? undefined
      : match.isStarcraft()
        ? getStarcraftTurn(next, slot)
        : { newWeather: null };

  return {
    type: "surrender",
    slot,
    ...(winners === undefined ? {} : { winningTeamPlayerIds: winners }),
    ...(handoff === undefined ? {} : { handoff }),
  };
}

export function applySurrenderEvent(match: MatchWrapper, event: SurrenderEvent) {
  const player = match.getPlayerBySlot(event.slot);

  if (player === undefined || player.data.status !== "alive") {
    throw new DispatchableError("Surrender requires an active player");
  }

  player.data.status = "surrendered";
  player.data.COPowerState = "no-power";
  delete player.data.starcraftScan;

  if (event.winningTeamPlayerIds !== undefined) {
    match.status = "finished";
    match.result = { reason: "surrender", winningTeamPlayerIds: event.winningTeamPlayerIds };
    return;
  }

  for (const unit of player.getUnits()) {
    unit.remove();
  }
  for (const tile of match.changeableTiles) {
    if ("playerSlot" in tile && tile.playerSlot === event.slot) {
      tile.playerSlot = -1;
    }
  }

  if (match.isFogOfWar()) {
    match.refreshStarcraftVision();
  }

  if (event.handoff !== undefined) {
    applyPassTurnEvent(match, { type: "passTurn", turns: [event.handoff] });
  }
}
