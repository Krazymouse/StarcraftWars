import { getUnitSpriteKey } from "frontend/components/match/unit-sprites";
import { AnimatedSprite, Container, Sprite, Text, Texture } from "pixi.js";
import type { Position } from "shared/schemas/position";
import type { UnitWrapper } from "shared/wrappers/unit";
import { baseTileSize, mapBorder } from "./board-geometry";
import type { LoadedSpriteSheet } from "./load-spritesheet";

function createBadge(x: number) {
  const badge = new Sprite(Texture.EMPTY);
  badge.position.set(x, 8);
  badge.eventMode = "none";
  return badge;
}

export class BattlefieldUnitSprite extends Container {
  private readonly body: AnimatedSprite;
  private readonly health = createBadge(8);
  private readonly healthText?: Text;
  private readonly capture = createBadge(0);

  constructor(
    unit: UnitWrapper,
    private readonly sheets: LoadedSpriteSheet,
  ) {
    super();
    this.eventMode = "none";
    this.body = new AnimatedSprite(this.textures(unit));
    this.body.animationSpeed = 0.07;
    this.body.play();
    this.addChild(this.body, this.capture, this.health);

    if (unit.match.isStarcraft()) {
      this.healthText = new Text("", {
        fontFamily: "sans-serif",
        fontSize: 9,
        fontWeight: "bold",
        fill: 0xffffff,
        stroke: 0x111820,
        strokeThickness: 2,
      });
      this.healthText.anchor.set(1);
      this.healthText.position.set(baseTileSize, baseTileSize);
      this.addChild(this.healthText);
    }

    this.update(unit);
  }

  private textures(unit: UnitWrapper) {
    return this.sheets[unit.player.data.army].animations[getUnitSpriteKey(unit.data.type)];
  }

  place([x, y]: Position) {
    this.position.set(x * baseTileSize + mapBorder, y * baseTileSize + mapBorder);
    this.zIndex = y;
  }

  faceMovement(unit: UnitWrapper, from: Position, to: Position) {
    const direction = from[1] === to[1] ? "side" : to[1] < from[1] ? "up" : "down";
    const key = getUnitSpriteKey(unit.data.type);
    const frames = this.sheets[unit.player.data.army].animations[`${key}-m${direction}`];
    this.setFrames(frames ?? this.textures(unit), direction === "side" && to[0] < from[0]);
  }

  private setFrames(frames: AnimatedSprite["textures"], flipped = false) {
    if (this.body.textures !== frames) {
      this.body.textures = frames;
      this.body.play();
    }

    this.body.anchor.x = flipped ? 1 : 0;
    this.body.scale.x = flipped ? -1 : 1;
  }

  update(unit: UnitWrapper) {
    this.setFrames(this.textures(unit));
    this.visible = true;
    this.place(unit.data.position);
    this.body.alpha = unit.match.isStarcraft() && unit.isStarcraftCloaked() ? 0.55 : 1;
    this.body.tint = unit.data.isReady ? 0xffffff : 0xbbbbbb;
    this.showHealth(unit.getVisualHP(), unit.data.stats !== "hidden");
    this.capture.visible =
      "currentCapturePoints" in unit.data && unit.data.currentCapturePoints !== undefined;

    if (this.capture.visible) {
      this.updateBadge(this.capture, "capturing.png");
    }
  }

  showHealth(hp: number, known = true) {
    const show = hp !== 10 && known;

    if (this.healthText !== undefined) {
      this.health.visible = false;
      this.healthText.visible = show;

      if (show) {
        this.healthText.text = String(hp);
      }
    } else {
      this.health.visible = show;

      if (show) {
        this.updateBadge(this.health, `health-${hp}.png`);
      }
    }
  }

  private updateBadge(badge: Sprite, key: string) {
    badge.texture = this.sheets.icons.textures[key] ?? Texture.EMPTY;
    badge.width = 8;
    badge.height = 8;
  }
}

export function renderUnitSprite(
  unit: UnitWrapper,
  spriteSheets: LoadedSpriteSheet,
  position = unit.data.position,
) {
  const sprite = new BattlefieldUnitSprite(unit, spriteSheets);
  sprite.place(position);
  return sprite;
}
