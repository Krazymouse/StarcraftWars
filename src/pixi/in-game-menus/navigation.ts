import type { Container } from "pixi.js";

export function pushMenu(layer: Container, menu: Container) {
  const previous = layer.children.at(-1);

  if (previous !== undefined) {
    previous.visible = false;
    menu.zIndex = Math.max(menu.zIndex, previous.zIndex);
  }

  layer.addChild(menu);
}

export function popMenu(layer: Container) {
  layer.children.at(-1)?.destroy({ children: true });
  const previous = layer.children.at(-1);

  if (previous === undefined) {
    return false;
  }

  previous.visible = true;
  return true;
}
