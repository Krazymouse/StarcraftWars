import { getRandomWeather } from "shared/match-logic/weather";
import type { MatchStartEvent } from "shared/types/events";
import type { MatchWrapper } from "shared/wrappers/match";

export function createMatchStartEvent(match: MatchWrapper): MatchStartEvent {
  return {
    type: "matchStart",
    weather:
      match.rules.weatherSetting === "random"
        ? getRandomWeather(match)
        : match.rules.weatherSetting,
  };
}

export function applyMatchStartEvent(match: MatchWrapper) {
  if (!match.isStarcraft()) {
    return;
  }

  const firstPlayer = match.getCurrentTurnPlayer();
  match.turn = 1;
  firstPlayer.data.funds += firstPlayer.getFundsPerTurn();

  if (match.isFogOfWar()) {
    match.refreshStarcraftVision();
  }
}
