import type { WWUnit } from "shared/schemas/unit";
import type { MatchWrapper } from "shared/wrappers/match";
import type { TeamWrapper } from "shared/wrappers/team";

export function starcraftBoardForTeam(match: MatchWrapper, team: TeamWrapper) {
  const changeableTiles = match.changeableTiles.map((tile) => {
    if (match.isFogOfWar() && "playerSlot" in tile && !team.isPositionVisible(tile.position)) {
      return { ...tile, playerSlot: -1 };
    }

    return tile;
  });

  const visibleEnemies = team
    .getEnemyUnits()
    .filter((unit) => team.canSeeStarcraftUnit(unit))
    .map((unit): WWUnit => {
      const stats = unit.getStarcraftStats();

      if (stats === undefined) {
        return unit.data;
      }

      const { movement, range, ammo } = stats;
      const observedStats = {
        movement,
        range: range === null ? null : ([range[0], range[1]] satisfies [number, number]),
        ammo,
      };
      const observed = { ...unit.data, observedStats };
      return observed;
    });
  const units = [...team.getUnits().map((unit) => unit.data), ...visibleEnemies];
  return { changeableTiles, units };
}
