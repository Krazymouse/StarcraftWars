import type { Match, MatchStatus, WWMap } from "@prisma/client";
import type { MatchRules } from "shared/schemas/match-rules";
import type { PlayerInMatch } from "./server-match-state";

export type FrontendMatch = {
  id: Match["id"];
  ruleset?: MatchRules["ruleset"];
  map: MapBasic;
  players: PlayerInMatch[];
  state: MatchStatus;
  turn: number;
};

export type MapBasic = Pick<WWMap, "id" | "name" | "numberOfPlayers">;
