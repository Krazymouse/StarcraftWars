import { baseTileSize, mapBorder } from "components/client-only/MatchRenderer";
import type { FrontendUnit } from "frontend/components/match/FrontendUnit";
import type { SpriteAnimationKeys } from "frontend/components/match/getSpritesheetData";
import type { ChangeableTileWithSprite } from "frontend/components/match/types";
import type { Resource } from "pixi.js";
import { AnimatedSprite, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Position } from "shared/schemas/position";
import type { Tile } from "shared/schemas/tile";
import type { ChangeableTile } from "shared/types/server-match-state";
import type { MatchWrapper } from "shared/wrappers/match";
import type { LoadedSpriteSheet } from "./load-spritesheet";

type AnimationsProperty = Record<SpriteAnimationKeys, Texture<Resource>[]>;

function getTileSprite(
  match: MatchWrapper,
  tile: ChangeableTile | Tile,
  spriteSheets: LoadedSpriteSheet,
): Sprite {
  if (!("playerSlot" in tile)) {
    let spriteName: string = tile.type;

    if ("fired" in tile && tile.fired) {
      spriteName = "usedSilo";
    }

    if ("variant" in tile) {
      spriteName += `-${tile.variant}`;
    }

    return new Sprite(spriteSheets.neutral.textures[`${spriteName}.png`]);
  }

  const propertyArt = tile.type === "crystal" ? "city" : tile.type;

  if (tile.playerSlot === -1) {
    const neutralArt = match.isStarcraft() && propertyArt === "hq" ? "city" : propertyArt;
    return new Sprite(spriteSheets.neutral.textures[neutralArt + "-0.png"]);
  }

  const player = match.getPlayerBySlot(tile.playerSlot);

  if (player === undefined) {
    throw new Error("Could not find player while rendering tile with playerSlot");
  }

  // for some reason pixi's spritesheet type doesn't index the generic properly, hence overwriting.
  const animations = spriteSheets[player.data.army].animations as AnimationsProperty;
  const tileSprite = new AnimatedSprite(animations[propertyArt]);
  tileSprite.animationSpeed = 0.04;
  tileSprite.play();

  return tileSprite;
}

export function renderMap(
  match: MatchWrapper<ChangeableTileWithSprite, FrontendUnit>,
  spriteSheets: LoadedSpriteSheet,
) {
  const mapContainer = new Container(); // TODO add x,y values for margin/border
  mapContainer.x = mapBorder;
  mapContainer.y = mapBorder;

  for (let y = 0; y < match.map.data.tiles.length; y++) {
    for (let x = 0; x < match.map.data.tiles[y].length; x++) {
      const tile = match.getTile([x, y]);

      const tileSprite = getTileSprite(match, tile, spriteSheets);

      // makes our sprites render at the bottom, not from the top.
      tileSprite.anchor.set(0, 1);

      tileSprite.x = x * baseTileSize;
      tileSprite.y = (y + 1) * baseTileSize;
      tileSprite.zIndex = y;

      if (tile.type === "crystal") {
        const crystal = new Graphics();
        crystal.lineStyle(1, 0xf4dcff);
        crystal.beginFill(0x9b48d8);
        crystal.drawPolygon([8, -17, 13, -12, 8, -7, 3, -12]);
        crystal.endFill();
        tileSprite.addChild(crystal);
      }

      mapContainer.addChild(tileSprite);

      if ("sprite" in tile) {
        tile.sprite = tileSprite;
      }
    }
  }

  //allows for us to use zIndex on the children of mapContainer
  mapContainer.sortableChildren = true;

  return mapContainer;
}

export const renderInvisInteractiveTiles = (
  match: MatchWrapper<ChangeableTileWithSprite, FrontendUnit>,
  onTileClick: (pos: Position) => Promise<void>,
  onTileHover: (pos: Position) => Promise<void>,
) => {
  const mapContainer = new Container();
  mapContainer.x = baseTileSize / 2;
  mapContainer.y = baseTileSize / 2;

  for (let y = 0; y < match.map.data.tiles.length; y++) {
    for (let x = 0; x < match.map.data.tiles[y].length; x++) {
      const tileSprite = new Sprite(Texture.EMPTY);
      tileSprite.height = baseTileSize;
      tileSprite.width = baseTileSize;

      // makes our sprites render at the bottom, not from the top.
      tileSprite.anchor.set(0, 1);

      tileSprite.x = x * baseTileSize;
      tileSprite.y = (y + 1) * baseTileSize;

      tileSprite.interactive = true;
      tileSprite.on("pointertap", () => {
        void onTileClick([x, y]);
      });
      tileSprite.on("pointerenter", () => {
        void onTileHover([x, y]);
      });

      mapContainer.addChild(tileSprite);
    }
  }

  //allows for us to use zIndex on the children of mapContainer
  mapContainer.sortableChildren = true;

  return mapContainer;
};
