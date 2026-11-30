import { Container } from "pixi.js";
import type { MatchWrapper } from "shared/wrappers/match";
import type { LoadedSpriteSheet } from "./load-spritesheet";
import { BattlefieldUnitSprite } from "./renderUnitSprite";

export function createUnitLayer(sheets: LoadedSpriteSheet) {
  const container = new Container();
  container.name = "units";
  container.eventMode = "none";
  container.sortableChildren = true;
  const sprites = new Map<string, BattlefieldUnitSprite>();

  return {
    container,
    sprites,
    reconcile(match: MatchWrapper) {
      const visible = new Set<string>();

      for (const unit of match.units) {
        const key = unit.getRenderId();
        visible.add(key);
        const existing = sprites.get(key);

        if (existing !== undefined) {
          existing.update(unit);
        } else {
          const sprite = new BattlefieldUnitSprite(unit, sheets);
          sprites.set(key, sprite);
          container.addChild(sprite);
        }
      }

      for (const [key, sprite] of sprites) {
        if (!visible.has(key)) {
          sprite.destroy({ children: true });
          sprites.delete(key);
        }
      }
    },
  };
}
