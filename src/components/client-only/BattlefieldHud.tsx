import { getTerrainDefenseStars } from "shared/match-logic/game-constants/terrain-properties";
import type { Position } from "shared/schemas/position";
import type { TileType } from "shared/schemas/tile";
import {
  canStarcraftCapture,
  captureMaximum,
  getStarcraftCaptureRemaining,
} from "shared/starcraft/logistics";
import {
  getStarcraftDefenseStars,
  getStarcraftMovementCost,
  getStarcraftProperty,
} from "shared/starcraft/map-tiles";
import type { MovementType } from "shared/starcraft/unit-registry";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import styles from "./BattlefieldFrame.module.css";

const tileNames: Record<TileType, string> = {
  plain: "Plains",
  forest: "Forest",
  mountain: "Mountain",
  road: "Road",
  river: "River",
  sea: "Deep water",
  reef: "Reef",
  shoal: "Shoal",
  unusedSilo: "Missile silo",
  usedSilo: "Used missile silo",
  pipe: "Pipeline",
  pipeSeam: "Pipe seam",
  bridge: "Bridge",
  base: "Base",
  port: "Port",
  airport: "Airport",
  city: "City",
  lab: "Lab",
  commtower: "Communications Tower",
  crystal: "Crystal",
  hq: "HQ",
};

const starcraftNames: Partial<Record<TileType, string>> = {
  base: "Factory",
  port: "Advanced Factory",
  city: "Mineral Outpost",
  lab: "Research Facility",
  pipe: "Barrier",
  pipeSeam: "Barrier",
};

export function battlefieldTileName(type: TileType, starcraft: boolean) {
  return starcraft ? (starcraftNames[type] ?? tileNames[type]) : tileNames[type];
}

const traversal: [MovementType, string][] = [
  ["infantry", "Foot"],
  ["treads", "Treads"],
  ["tires", "Tires"],
  ["air", "Air"],
];

export function BattlefieldHud({
  viewer,
  position,
}: {
  viewer: PlayerInMatchWrapper;
  position: Position | null;
}) {
  const { match } = viewer;

  if (position === null) {
    return <div className={styles.hud} aria-label="Battlefield information" />;
  }

  const tile = match.getTile(position);
  const starcraft = match.isStarcraft();
  const visible = viewer.team.isPositionVisible(position);
  const unit = viewer.team.canSeeUnitAtPosition(position) ? match.getUnit(position) : undefined;
  const statsVisible = unit !== undefined && unit.data.stats !== "hidden";
  const ammo = statsVisible ? unit.getAmmo() : null;
  const energy = statsVisible ? unit.getEnergy() : null;
  const defense = starcraft
    ? getStarcraftDefenseStars(tile.type)
    : getTerrainDefenseStars(tile.type);
  const owner =
    "playerSlot" in tile
      ? visible
        ? (match.getPlayerBySlot(tile.playerSlot)?.data.name ?? "Neutral")
        : "Unknown owner"
      : undefined;
  const income =
    starcraft && "playerSlot" in tile && getStarcraftProperty(tile.type).income > 0
      ? match.rules.fundsPerProperty
      : undefined;
  const capture =
    visible && "playerSlot" in tile
      ? unit !== undefined && "currentCapturePoints" in unit.data
        ? (unit.data.currentCapturePoints ?? (starcraft ? captureMaximum : undefined))
        : starcraft
          ? captureMaximum
          : undefined
      : undefined;
  const progress =
    starcraft && unit !== undefined && capture !== undefined && canStarcraftCapture(unit, position)
      ? capture - getStarcraftCaptureRemaining(unit, position)
      : undefined;
  const movement = unit?.getMovementCost(position);

  return (
    <div className={styles.hud} aria-label="Battlefield information">
      <div className={styles.hudRow} aria-label="Hovered terrain">
        <strong>{battlefieldTileName(tile.type, starcraft)}</strong>
        <span className={styles.defenseStars} aria-label={`${defense} defense stars`}>
          {defense > 0 ? "★".repeat(defense) : "☆"}
        </span>
        {owner !== undefined && <span>{owner}</span>}
        {capture !== undefined && <span>{capture} CP</span>}
        {progress !== undefined && <span>−{progress} CP per capture</span>}
        {income !== undefined && <span>+{income} minerals/turn when owned</span>}
        {movement !== undefined && (
          <span>{movement === null ? "Blocked" : `Move cost ${movement}`}</span>
        )}
      </div>
      {unit !== undefined ? (
        <div className={styles.hudRow} aria-label="Hovered unit">
          <strong>{unit.properties.displayName}</strong>
          {statsVisible && <span>{unit.getVisualHP()} HP</span>}
          {ammo !== null && <span>{ammo} ammo</span>}
          {energy !== null && <span>{energy} energy</span>}
        </div>
      ) : starcraft ? (
        <div className={styles.hudRow} aria-label="Traversal costs">
          {traversal.map(([type, name]) => (
            <span key={type}>
              {name} {getStarcraftMovementCost(type, tile.type) ?? "—"}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
