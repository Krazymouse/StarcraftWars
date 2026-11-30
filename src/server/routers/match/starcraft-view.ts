import { createHmac } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type {
  BattlefieldAnimation,
  StarcraftBoardUpdate,
  StarcraftBoardView,
} from "shared/types/battlefield";
import type { WWUnit } from "shared/schemas/unit";
import type { MatchWrapper } from "shared/wrappers/match";
import type { TeamWrapper } from "shared/wrappers/team";
import type { UnitWrapper } from "shared/wrappers/unit";
import { redactStarcraftPlayer } from "./util";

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

      const { movement, range, ammo, energy } = stats;
      const observedStats = {
        movement,
        range: range === null ? null : ([range[0], range[1]] satisfies [number, number]),
        ammo,
        energy:
          energy === undefined ? undefined : { max: energy.max, regeneration: energy.regeneration },
      };
      const observed = { ...data, observedStats };
      return observed;
    });
  const units = [...team.getUnits().map(renderUnitForClient), ...visibleEnemies];
  return { changeableTiles, units };
}

export function starcraftViewForTeam(match: MatchWrapper, team: TeamWrapper): StarcraftBoardView {
  return {
    ...starcraftBoardForTeam(match, team),
    revision: team.boardRevision,
    visibleTiles: match.isFogOfWar()
      ? match.map.data.tiles.flatMap((row, y) => row.map((_, x) => team.isPositionVisible([x, y])))
      : undefined,
    status: match.status,
    turn: match.turn,
    players: match
      .getAllPlayers()
      .map((player) => (player.team === team ? player.data : redactStarcraftPlayer(player.data))),
  };
}

function changedRows<Row>(
  before: Row[],
  after: Row[],
  key: (row: Row) => string | number | undefined,
) {
  const byKey = new Map(before.map((row) => [key(row), row]));
  return after.filter((row) => !isDeepStrictEqual(row, byKey.get(key(row))));
}

export function diffStarcraftView(
  before: StarcraftBoardView,
  after: StarcraftBoardView,
  animation?: BattlefieldAnimation,
): StarcraftBoardUpdate | undefined {
  const knownIds = new Set(after.units.map(({ renderId }) => renderId));
  const removedUnitIds = before.units.flatMap(({ renderId }) =>
    renderId !== undefined && !knownIds.has(renderId) ? [renderId] : [],
  );
  const changedUnits = changedRows(before.units, after.units, (unit) => unit.renderId);
  const changedTiles = changedRows(before.changeableTiles, after.changeableTiles, (tile) =>
    tile.position.join(","),
  );
  const changedPlayers = changedRows(before.players, after.players, (player) => player.slot);

  const visibilityChanged = !isDeepStrictEqual(before.visibleTiles, after.visibleTiles);

  if (
    !visibilityChanged &&
    changedUnits.length === 0 &&
    removedUnitIds.length === 0 &&
    changedTiles.length === 0 &&
    changedPlayers.length === 0 &&
    before.status === after.status &&
    before.turn === after.turn &&
    animation === undefined
  ) {
    return undefined;
  }

  return {
    revision: before.revision + 1,
    ...(visibilityChanged ? { visibleTiles: after.visibleTiles } : {}),
    changedUnits,
    removedUnitIds,
    changedTiles,
    changedPlayers,
    status: after.status,
    turn: after.turn,
    animation,
  };
}
