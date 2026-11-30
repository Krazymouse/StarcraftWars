import { Container } from "pixi.js";
import type { MainAction } from "shared/schemas/action";
import { getNeighbourPositions, type Path } from "shared/schemas/position";
import type { TargetedAbilityId } from "shared/starcraft/abilities";
import {
  starcraftAbilityTargetPositions,
  visibleStrafeTargets,
} from "shared/starcraft/active-abilities";
import type { UnitWrapper } from "shared/wrappers/unit";
import { createTilesContainer, onPrimaryTap } from "./interactiveTileFunctions";
import { tileConstructor } from "./sprite-constructor";

export function renderStarcraftAbilityTargets(
  caster: UnitWrapper,
  path: Path,
  abilityId: TargetedAbilityId,
  sendAction: (action: MainAction) => Promise<void>,
  clearSelection: () => void,
) {
  const container = new Container();
  container.name = "starcraftAbilityTargets";
  container.zIndex = 999;

  for (const position of starcraftAbilityTargetPositions(caster, path, abilityId)) {
    const tile = tileConstructor(position, abilityId === "heal" ? "#52dcb0" : "#da75ff", 0.35);

    if (abilityId === "psionicStorm") {
      tile.on("pointerenter", () => {
        container.getChildByName("stormFootprint")?.destroy({ children: true });
        const cross = new Container();
        cross.name = "stormFootprint";
        cross.eventMode = "none";

        for (const point of [position, ...getNeighbourPositions(position)]) {
          if (!caster.match.map.isOutOfBounds(point)) {
            cross.addChild(tileConstructor(point, "#b43de0", 0.5));
          }
        }

        container.addChild(cross);
      });
      tile.on("pointerleave", () =>
        container.getChildByName("stormFootprint")?.destroy({ children: true }),
      );
    }

    onPrimaryTap(tile, () => {
      void sendAction({
        type: "move",
        path,
        subAction: { type: "starcraftAbility", abilityId, target: position },
      });
      clearSelection();
      container.destroy({ children: true });
    });
    container.addChild(tile);
  }

  return container;
}

export function renderStrafePreview(caster: UnitWrapper, path: Path) {
  const markers = createTilesContainer(
    visibleStrafeTargets(caster, path),
    "#da75ff",
    999,
    "strafePreview",
  );
  markers.eventMode = "none";
  return markers;
}
