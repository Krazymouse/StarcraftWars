import type { SpriteAnimationKeys } from "frontend/components/match/getSpritesheetData";
import type { Resource } from "pixi.js";
import { AnimatedSprite, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Position } from "shared/schemas/position";
import type { Tile } from "shared/schemas/tile";
import type { ChangeableTile } from "shared/types/server-match-state";
import type { MatchWrapper } from "shared/wrappers/match";
import { baseTileSize, mapBorder } from "./board-geometry";
import type { LoadedSpriteSheet } from "./load-spritesheet";

type AnimationsProperty = Record<SpriteAnimationKeys, Texture<Resource>[]>;

export function createMapLayer(name: string) {
  const layer = new Container();
  layer.name = name;
  layer.position.set(mapBorder, mapBorder);
  layer.sortableChildren = true;
  return layer;
}

function getTileSprite(
  match: MatchWrapper,
  tile: ChangeableTile | Tile,
  spriteSheets: LoadedSpriteSheet,
): Sprite {
  if (!("playerSlot" in tile)) {
    const type = "fired" in tile && tile.fired ? "usedSilo" : tile.type;
    const suffix = "variant" in tile ? `-${tile.variant}` : "";
    return new Sprite(spriteSheets.neutral.textures[`${type}${suffix}.png`]);
  }

  const art = tile.type === "crystal" ? "city" : tile.type;
  const owner = tile.playerSlot < 0 ? undefined : match.getPlayerBySlot(tile.playerSlot);

  if (owner === undefined) {
    const neutralArt = match.isStarcraft() && art === "hq" ? "city" : art;
    return new Sprite(spriteSheets.neutral.textures[`${neutralArt}-0.png`]);
  }

  const animations = spriteSheets[owner.data.army].animations as AnimationsProperty;
  const sprite = new AnimatedSprite(animations[art]);
  sprite.animationSpeed = 0.04;
  sprite.play();
  return sprite;
}

function positionSprite(sprite: Sprite, [x, y]: Position) {
  sprite.anchor.set(0, 1);
  sprite.position.set(x * baseTileSize, (y + 1) * baseTileSize);
  sprite.zIndex = y;
}

function drawTile(
  match: MatchWrapper,
  tile: ChangeableTile | Tile,
  position: Position,
  sheets: LoadedSpriteSheet,
) {
  const sprite = getTileSprite(match, tile, sheets);
  positionSprite(sprite, position);

  if (tile.type === "crystal") {
    const crystal = new Graphics();
    crystal.lineStyle(1, 0xf4dcff);
    crystal.beginFill(0x9b48d8);
    crystal.drawPolygon([8, -17, 13, -12, 8, -7, 3, -12]);
    crystal.endFill();
    sprite.addChild(crystal);
  }

  return sprite;
}

export function renderMap(initial: MatchWrapper, sheets: LoadedSpriteSheet) {
  const terrain = createMapLayer("terrain");
  const properties = createMapLayer("properties");
  terrain.eventMode = "none";
  properties.eventMode = "none";
  const mutablePositions = new Set(
    initial.changeableTiles.map(({ position }) => position.join(",")),
  );
  const sprites = new Map<string, { appearance: string; sprite: Sprite }>();

  initial.map.data.tiles.forEach((row, y) => {
    row.forEach((tile, x) => {
      const position: Position = [x, y];

      if (!mutablePositions.has(position.join(","))) {
        terrain.addChild(drawTile(initial, tile, position, sheets));
      }
    });
  });

  return {
    terrain,
    properties,
    reconcile(match: MatchWrapper) {
      for (const { position } of match.changeableTiles) {
        const tile = match.getTile(position);
        const key = position.join(",");
        const appearance = JSON.stringify([
          tile.type,
          "variant" in tile ? tile.variant : null,
          "fired" in tile ? tile.fired : null,
          "playerSlot" in tile ? (match.getPlayerBySlot(tile.playerSlot)?.data.army ?? null) : null,
          "playerSlot" in tile ? tile.playerSlot : null,
        ]);
        const existing = sprites.get(key);

        if (existing?.appearance === appearance) {
          continue;
        }

        existing?.sprite.destroy({ children: true });
        const sprite = drawTile(match, tile, position, sheets);
        properties.addChild(sprite);
        sprites.set(key, { appearance, sprite });
      }
    },
  };
}

export function renderInvisInteractiveTiles(
  match: MatchWrapper,
  onTileClick: (position: Position) => void,
  onTileHover: (position: Position) => void,
) {
  const layer = createMapLayer("board-input");
  layer.eventMode = "passive";

  match.map.data.tiles.forEach((row, y) => {
    row.forEach((_tile, x) => {
      const sprite = new Sprite(Texture.EMPTY);
      positionSprite(sprite, [x, y]);
      sprite.width = baseTileSize;
      sprite.height = baseTileSize;
      sprite.eventMode = "static";
      sprite.on("pointertap", (event) => {
        if (event.button === 0) {
          onTileClick([x, y]);
        }
      });
      sprite.on("pointerenter", () => onTileHover([x, y]));
      layer.addChild(sprite);
    });
  });

  return layer;
}
