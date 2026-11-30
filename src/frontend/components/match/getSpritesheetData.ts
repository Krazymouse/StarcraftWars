import type { ISpritesheetData } from "pixi.js";
import type { Army } from "shared/schemas/army";
import type { PropertyTileType } from "shared/schemas/tile";
import type { AdvanceWarsUnitType } from "shared/schemas/unit";

export type SheetNames = Army | "neutral" | "arrow" | "icons";

export type SpriteAnimationKeys =
  | PropertyTileType
  | TileAnimationVariants
  | AdvanceWarsUnitType
  | UnitAnimationVariants;

export type ArmySpritesheetData = ISpritesheetData & {
  animations: Record<SpriteAnimationKeys, undefined>;
};

export type SpritesheetDataByArmy = Record<SheetNames, ArmySpritesheetData>;

type TileAnimationVariants = `${PropertyTileType}_${"rain" | "snow"}`;
type UnitMoveDirection = "down" | "side" | "up";
type UnitAnimationVariants = `${AdvanceWarsUnitType}-m${UnitMoveDirection}`;
