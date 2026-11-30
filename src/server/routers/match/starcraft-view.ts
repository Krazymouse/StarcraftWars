import type { MatchWrapper } from "shared/wrappers/match";
import type { TeamWrapper } from "shared/wrappers/team";

export function starcraftBoardForTeam(match: MatchWrapper, team: TeamWrapper) {
  const changeableTiles = match.changeableTiles.map((tile) => {
    if (match.isFogOfWar() && "playerSlot" in tile && !team.isPositionVisible(tile.position)) {
      return { ...tile, playerSlot: -1 };
    }

    return tile;
  });

  const units = [...team.getUnits().map((unit) => unit.data), ...team.getEnemyUnitsInVision()];
  return { changeableTiles, units };
}
