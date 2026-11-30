import { Graphics, type Ticker } from "pixi.js";
import type { Position } from "shared/schemas/position";
import type { BattlefieldAnimation } from "shared/types/battlefield";
import type { MatchWrapper } from "shared/wrappers/match";
import { UnitWrapper } from "shared/wrappers/unit";
import { baseTileSize } from "./board-geometry";
import type { setupApp } from "./setupApp";

function tween(
  ticker: Ticker,
  duration: number,
  signal: AbortSignal,
  draw?: (progress: number) => void,
) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    let elapsed = 0;

    const finish = () => {
      ticker.remove(update);
      signal.removeEventListener("abort", finish);
      resolve();
    };

    const update = () => {
      elapsed += ticker.elapsedMS;
      const progress = Math.min(1, elapsed / duration);
      draw?.(progress);

      if (progress === 1) {
        finish();
      }
    };

    draw?.(0);
    signal.addEventListener("abort", finish, { once: true });
    ticker.add(update);
  });
}

const impactColors = {
  capture: 0xf5d16a,
  ability: 0xb995ff,
  production: 0x76e3b3,
  interrupted: 0xefba69,
};

export async function playBattlefieldAnimation(
  scene: ReturnType<typeof setupApp>,
  match: MatchWrapper,
  animation: BattlefieldAnimation,
  signal: AbortSignal,
) {
  const { movement, impact, damage } = animation;

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || signal.aborted) {
    return;
  }

  if (movement !== undefined) {
    const unit = new UnitWrapper(movement.unit, match);
    const sprite = scene.units.ensure(unit);

    for (const [index, segment] of movement.segments.entries()) {
      if (signal.aborted) {
        return;
      }

      if (index > 0) {
        sprite.visible = false;
        await tween(scene.ticker, 110, signal);

        if (signal.aborted) {
          return;
        }
      }

      sprite.visible = true;
      sprite.place(segment[0]);

      for (let i = 1; i < segment.length; i++) {
        const from = segment[i - 1];
        const to = segment[i];
        sprite.faceMovement(unit, from, to);

        await tween(scene.ticker, 110, signal, (progress) => {
          sprite.place([
            from[0] + (to[0] - from[0]) * progress,
            from[1] + (to[1] - from[1]) * progress,
          ]);
        });

        if (signal.aborted) {
          return;
        }
      }
    }

    if (movement.endsVisible === false) {
      sprite.visible = false;
    }
  }

  for (const hits of damage ?? []) {
    if (signal.aborted) {
      return;
    }

    const rings = new Graphics();
    const center = baseTileSize / 2;
    rings.lineStyle(1.5, 0xff3b3b);
    const targets = hits.map(({ unit, hp }) => {
      const [x, y] = unit.position;
      const sprite = scene.units.ensure(new UnitWrapper(unit, match));
      rings.drawCircle(x * baseTileSize + center, y * baseTileSize + center, baseTileSize * 0.71);
      return { sprite, hp };
    });
    scene.effects.addChild(rings);
    await tween(scene.ticker, 1000, signal);

    if (!rings.destroyed) {
      rings.destroy();
    }

    if (signal.aborted) {
      return;
    }

    for (const { sprite, hp } of targets) {
      sprite.showHealth(Math.ceil(hp / 10));

      if (hp === 0) {
        sprite.visible = false;
      }
    }
  }

  if (impact !== undefined) {
    const flash = new Graphics();
    const radius = baseTileSize / 2;
    flash.lineStyle(1, impactColors[impact.kind]);
    flash.beginFill(impactColors[impact.kind], 0.16);

    for (const [x, y] of impact.positions) {
      flash.drawCircle(x * baseTileSize + radius, y * baseTileSize + radius, radius * 0.85);
    }

    flash.endFill();
    scene.effects.addChild(flash);
    await tween(scene.ticker, 155, signal, (progress) => {
      flash.alpha = 1 - progress;
    });

    if (!flash.destroyed) {
      flash.destroy();
    }
  }
}

/** A legacy fog path can already be discontinuous after filtering. */
export function splitAdjacentPath(path: Position[]) {
  const segments: Position[][] = [];
  let previous: Position | undefined;

  for (const position of path) {
    if (
      previous === undefined ||
      Math.abs(previous[0] - position[0]) + Math.abs(previous[1] - position[1]) !== 1
    ) {
      segments.push([position]);
    } else {
      segments[segments.length - 1].push(position);
    }

    previous = position;
  }

  return segments;
}
