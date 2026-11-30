import { TRPCError } from "@trpc/server";
import type { MatchCommander } from "shared/schemas/co";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { PlayerInMatch } from "shared/types/server-match-state";
import type { MapWrapper } from "shared/wrappers/map";
import type { MatchWrapper } from "shared/wrappers/match";

export const throwIfMatchNotInSetupState = (match: MatchWrapper) => {
  if (match.status !== "setup") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This action requires the match to be in 'setup' state, but it isn't",
    });
  }
};

const mapToFrontend = (map: MapWrapper) => ({
  id: map.data.id,
  name: map.data.name,
  numberOfPlayers: map.data.numberOfPlayers,
});

export const matchToFrontend = (match: MatchWrapper) => ({
  id: match.id,
  map: mapToFrontend(match.map),
  ...(match.rules.ruleset === undefined ? {} : { ruleset: match.rules.ruleset }),
  players: match
    .getAllPlayers()
    .map((player) => (match.isStarcraft() ? redactStarcraftPlayer(player.data) : player.data)),
  state: match.status,
  turn: match.turn,
});

export function redactStarcraftPlayer(player: PlayerInMatch): PlayerInMatch {
  const redacted = { ...player, funds: 0, research: [], powerMeter: 0 };
  delete redacted.starcraftScan;
  return redacted;
}

export function validateMatchCommander(isStarcraft: boolean, coId: MatchCommander) {
  if ((coId.version === starcraftRuleset) !== isStarcraft) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Commander belongs to a different ruleset",
    });
  }
}

export function getMatchMember(match: MatchWrapper, playerId: string) {
  const player = match.getPlayerById(playerId);

  if (player === undefined) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You are not a player in this match" });
  }

  return player;
}
