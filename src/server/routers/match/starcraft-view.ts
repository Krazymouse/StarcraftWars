import { createHmac } from "node:crypto";
import type { WWUnit } from "shared/schemas/unit";
import type { MatchWrapper } from "shared/wrappers/match";
import type { TeamWrapper } from "shared/wrappers/team";
import type { UnitWrapper } from "shared/wrappers/unit";

export function renderUnitForClient(unit: UnitWrapper): WWUnit {
  const renderId = createHmac("sha256", process.env.NEXTAUTH_SECRET ?? unit.match.id)
    .update(`${unit.match.id}/${unit.match.getUnitOrdinal(unit)}`)
    .digest("base64url")
    .slice(0, 22);
  return { ...unit.data, renderId };
}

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
      const data = renderUnitForClient(unit);

      if (stats === undefined) {
        return data;
      }

      const { movement, range, ammo } = stats;
      const observedStats = {
        movement,
        range: range === null ? null : ([range[0], range[1]] satisfies [number, number]),
        ammo,
      };
      const observed = { ...data, observedStats };
      return observed;
    });
  const units = [...team.getUnits().map(renderUnitForClient), ...visibleEnemies];
  return { changeableTiles, units };
}
