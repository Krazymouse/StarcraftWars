import { starcraftRuleset } from "shared/schemas/game-version";
import type { Position } from "shared/schemas/position";
import type { TileType } from "shared/schemas/tile";
import { advanceWarsUnitTypes, type UnitType } from "shared/schemas/unit";
import { commanders } from "shared/starcraft/commanders";
import { productionTiles } from "shared/starcraft/map-tiles";
import { isStarcraftUnitId, units } from "shared/starcraft/unit-registry";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import { unitPropertiesMap } from "./game-constants/unit-properties";

export function getProductionCost(
  player: PlayerInMatchWrapper,
  tileType: TileType,
  unitType: UnitType,
): number | null {
  const { match } = player;

  if (match.rules.bannedUnitTypes.includes(unitType)) {
    return null;
  }

  if (match.isStarcraft()) {
    const { coId } = player.data;

    if (
      coId.version !== starcraftRuleset ||
      !isStarcraftUnitId(unitType) ||
      !commanders[coId.name].production.includes(unitType)
    ) {
      return null;
    }

    const unit = units[unitType];
    return productionTiles[unit.facility] === tileType ? unit.cost : null;
  }

  if (
    isStarcraftUnitId(unitType) ||
    (match.rules.labUnitTypes.includes(unitType) && !player.hasLab())
  ) {
    return null;
  }

  const { cost, facility } = unitPropertiesMap[unitType];
  const canBuildInCity =
    tileType === "city" && facility === "base" && player.isUsingPower("super-co-power", "hachi");

  if (tileType !== facility && !canBuildInCity) {
    return null;
  }

  return player.getHook("buildCost")?.(cost, match) ?? cost;
}

export function getBuildOptions(player: PlayerInMatchWrapper, position: Position) {
  const { match } = player;

  if (
    match.status !== "playing" ||
    player.data.hasCurrentTurn !== true ||
    player.data.status !== "alive" ||
    match.map.isOutOfBounds(position)
  ) {
    return [];
  }

  const tile = match.getTile(position);

  if (!player.owns(tile) || match.getUnit(position) !== undefined) {
    return [];
  }

  const { coId } = player.data;
  const candidates =
    coId.version === starcraftRuleset ? commanders[coId.name].production : advanceWarsUnitTypes;
  const hasRoom = player.getUnits().length < match.rules.unitCapPerPlayer;

  return candidates
    .flatMap((unitType) => {
      const cost = getProductionCost(player, tile.type, unitType);
      return cost === null
        ? []
        : [{ unitType, cost, selectable: hasRoom && cost <= player.data.funds }];
    })
    .sort((a, b) => a.cost - b.cost);
}
