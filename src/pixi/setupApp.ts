import { Container, type Application } from "pixi.js";
import type { Position } from "shared/schemas/position";
import type { MatchWrapper } from "shared/wrappers/match";
import { renderMultiplier } from "./board-geometry";
import type { LoadedSpriteSheet } from "./load-spritesheet";
import { createMapLayer, renderInvisInteractiveTiles, renderMap } from "./renderMap";
import { createUnitLayer } from "./renderUnits";

export function setupApp(
  app: Application<HTMLCanvasElement>,
  match: MatchWrapper,
  spriteSheets: LoadedSpriteSheet,
  onTileClick: (position: Position) => void,
  onTileHover: (position: Position) => void,
) {
  const camera = new Container();
  camera.name = "camera";
  camera.scale.set(renderMultiplier);
  const map = renderMap(match, spriteSheets);
  const units = createUnitLayer(spriteSheets);
  const scan = createMapLayer("scan");
  const range = createMapLayer("range");
  const inspection = createMapLayer("inspection");
  const effects = createMapLayer("effects");
  const interaction = renderInvisInteractiveTiles(match, onTileClick, onTileHover);
  const menus = createMapLayer("menus");
  scan.eventMode = "none";
  range.eventMode = "none";
  inspection.eventMode = "none";
  effects.eventMode = "none";
  menus.eventMode = "passive";

  camera.addChild(
    map.terrain,
    map.properties,
    scan,
    range,
    inspection,
    units.container,
    effects,
    interaction,
    menus,
  );
  app.stage.addChild(camera);
  return {
    camera,
    map,
    units,
    scan,
    range,
    inspection,
    effects,
    interaction,
    menus,
    ticker: app.ticker,
  };
}

export function clearLayer(layer: Container) {
  for (const child of layer.removeChildren()) {
    child.destroy({ children: true });
  }
}
