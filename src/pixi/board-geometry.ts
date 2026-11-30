import type { Container } from "pixi.js";
import { clamp } from "shared/math-utils";
import type { MapWrapper } from "shared/wrappers/map";

export const baseTileSize = 16;
export const renderMultiplier = 2;
export const renderedTileSize = baseTileSize * renderMultiplier;
export const mapBorder = baseTileSize / 2;

export function fitBoardOverlay(overlay: Container, map: MapWrapper) {
  const { x, y, width, height } = overlay.getLocalBounds();
  const boardWidth = (map.width + 1) * baseTileSize;
  const boardHeight = (map.height + 1) * baseTileSize;
  const margin = 1;
  const scale = Math.min(1, (boardWidth - 2 * margin) / width, (boardHeight - 2 * margin) / height);
  overlay.scale.set(scale);
  overlay.x = clamp(
    margin - mapBorder - x * scale,
    overlay.x,
    boardWidth - margin - mapBorder - (x + width) * scale,
  );
  overlay.y = clamp(
    margin - mapBorder - y * scale,
    overlay.y,
    boardHeight - margin - mapBorder - (y + height) * scale,
  );
}
