import type { PlayerSlot } from "shared/schemas/player-slot";
import type { Turn } from "shared/types/events";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { TeamWrapper } from "shared/wrappers/team";

export const crystalVictoryCount = 3;

export function countTeamCrystals(team: TeamWrapper, defeatedSlot?: PlayerSlot) {
  const owners = new Set(
    team.players
      .filter(({ data }) => data.status === "alive" && data.slot !== defeatedSlot)
      .map(({ data }) => data.slot),
  );
  return team.match.changeableTiles.filter(
    (tile) => tile.type === "crystal" && owners.has(tile.playerSlot),
  ).length;
}

export function getStarcraftTurn(
  nextPlayer: PlayerInMatchWrapper,
  defeatedSlot?: PlayerSlot,
): Turn {
  const crystals = nextPlayer.match.changeableTiles.filter((tile) => tile.type === "crystal");
  const wins =
    crystals.length === crystalVictoryCount &&
    countTeamCrystals(nextPlayer.team, defeatedSlot) === crystalVictoryCount;
  return {
    newWeather: null,
    starcraftEnergyRecovery: true,
    starcraftCloakUpkeep: true,
    ...(wins ? { starcraftCrystalVictory: true } : {}),
  };
}

export function finishCrystalVictory(team: TeamWrapper) {
  for (const player of team.match.getAllPlayers()) {
    if (player.team !== team && player.data.status === "alive") {
      player.data.status = "crystals-lost";
    }
  }

  team.match.status = "finished";
}
