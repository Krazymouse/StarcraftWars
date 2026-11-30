import { BitmapText, Container, Sprite, Texture } from "pixi.js";
import type { MutableRefObject } from "react";
import {
  AvailableSubActions,
  getAvailableSubActions,
} from "shared/match-logic/events/available-sub-actions";
import {
  addDirection,
  allDirections,
  isSamePosition,
  type Position,
} from "shared/schemas/position";
import { getActiveAbilityLabel, isTargetedAbility } from "shared/starcraft/abilities";
import { getStarcraftAbilityOptions } from "shared/starcraft/active-abilities";
import type { UnitWrapper } from "shared/wrappers/unit";
import { baseTileSize } from "../board-geometry";
import type { MainAction } from "../../shared/schemas/action";
import type { MatchWrapper } from "../../shared/wrappers/match";
import type { PlayerInMatchWrapper } from "../../shared/wrappers/player-in-match";
import { onPrimaryTap } from "../interactiveTileFunctions";
import type { LoadedSpriteSheet } from "../load-spritesheet";
import { renderAttackTiles } from "../renderAttackTiles";
import { renderStarcraftAbilityTargets, renderStrafePreview } from "../starcraft-ability-targets";
import { tileConstructor } from "../sprite-constructor";
import { pushMenu } from "./navigation";
import { createInGameMenu } from "./menuTemplate";
import { createUnloadMenu } from "./unloadSubactionMenu";

export const createSubActionMenuElement = (
  subActionName: string,
  numberInList: number,
  widthInTiles = 3,
  { rightLabel, state }: { rightLabel?: string; state?: "purchased" | "unavailable" } = {},
) => {
  const unitSize = baseTileSize / 2;
  const yValue = numberInList * unitSize * 2;

  const menuElement = new Container();
  menuElement.eventMode = "static";

  //the grey rectangle bg that each unit has
  const actionBG = new Sprite(Texture.WHITE);
  actionBG.x = 0;
  actionBG.y = yValue;
  //TODO: Standardize these sizes
  actionBG.width = baseTileSize * (widthInTiles - 0.2);
  actionBG.height = unitSize * 1.35;
  actionBG.eventMode = "static";
  actionBG.tint = state === "purchased" ? "#82e4bc" : "#ffffff";
  actionBG.alpha = 0.5;
  menuElement.addChild(actionBG);

  const actionText = new BitmapText(`${subActionName}`, {
    fontName: "awFont",
    fontSize: 10,
  });
  actionText.y = yValue;
  actionText.x = baseTileSize;
  //trying to line it up nicely wiht the unit icon
  actionText.anchor.set(0, -0.3);
  menuElement.addChild(actionText);

  if (rightLabel !== undefined) {
    const cost = new BitmapText(rightLabel, { fontName: "awFont", fontSize: 10 });
    cost.position.set(baseTileSize * (widthInTiles - 0.5), yValue);
    cost.anchor.set(1, -0.3);
    menuElement.addChild(cost);
    actionText.x = 4;
    const labelWidth = cost.x - cost.width - actionText.x - 5;
    actionText.scale.x = Math.min(1, labelWidth / actionText.width);
  }

  if (state === "unavailable") {
    menuElement.alpha = 0.55;
  } else if (state === "purchased") {
    actionBG.alpha = 1;
  } else {
    menuElement.on("pointerenter", () => {
      actionBG.alpha = 1;
    });
    menuElement.on("pointerleave", () => {
      actionBG.alpha = 0.5;
    });
  }

  return menuElement;
};

export default function subActionMenu(
  match: MatchWrapper,
  player: PlayerInMatchWrapper,
  newPosition: Position,
  unit: UnitWrapper,
  currentUnitClickedRef: React.MutableRefObject<UnitWrapper | null>,
  pathRef: MutableRefObject<Position[] | null>,
  mapContainer: Container,
  interactiveContainer: Container,
  spriteSheets: LoadedSpriteSheet,
  sendAction: (action: MainAction) => Promise<void>,
  setMenuHelp: (message: string | null) => void,
) {
  const hasMoved =
    pathRef.current !== null &&
    !(
      pathRef.current.length === 0 ||
      (pathRef.current.length === 1 && isSamePosition(pathRef.current[0], newPosition))
    );

  const menuOptions = getAvailableSubActions(match, player, unit, newPosition, hasMoved);

  const path = [...(pathRef.current ?? [unit.data.position])];
  const abilityOptions =
    match.isStarcraft() && menuOptions.has(AvailableSubActions.Wait)
      ? getStarcraftAbilityOptions(unit, path)
      : [];
  const energy = match.isStarcraft() ? unit.getEnergy() : null;
  const width = energy !== null || abilityOptions.length > 0 ? 8 : 3;
  const menuElements: Container[] = [];

  if (energy !== null) {
    const max = unit.getStarcraftStats()?.energy?.max ?? energy;
    const energyRow = createSubActionMenuElement(`ENERGY ${energy}/${max}`, 0, width);
    energyRow.eventMode = "none";
    menuElements.push(energyRow);
  }

  for (const [name, subAction] of menuOptions) {
    const menuElement = createSubActionMenuElement(
      AvailableSubActions[name].toUpperCase(),
      menuElements.length,
      width,
    );

    onPrimaryTap(menuElement, () => {
      switch (name) {
        case AvailableSubActions.Attack: {
          pushMenu(
            interactiveContainer,
            renderAttackTiles(
              interactiveContainer,
              match,
              currentUnitClickedRef,
              spriteSheets,
              pathRef,
              mapContainer,
              sendAction,
              //either last path position or asuumes unit didn't move
              pathRef.current ? pathRef.current[pathRef.current.length - 1] : unit.data.position,
            ),
          );
          break;
        }

        case AvailableSubActions.Repair: {
          const repairTilesContainer = new Container();
          repairTilesContainer.name = "repairUnitsBox";

          for (const dir of allDirections) {
            if (match.map.isOutOfBounds(addDirection(unit.data.position, dir))) {
              continue;
            }

            const unitToRepair = match.getUnit(addDirection(unit.data.position, dir));

            if (unitToRepair && unitToRepair.player.data.slot === unit.player.data.slot) {
              const repairTile = tileConstructor(addDirection(unit.data.position, dir), "#43d9e4");
              repairTile.eventMode = "static";

              onPrimaryTap(repairTile, () => {
                if (currentUnitClickedRef.current !== null) {
                  const path = pathRef.current
                    ? pathRef.current
                    : [currentUnitClickedRef.current.data.position];

                  void sendAction({
                    type: "move",
                    subAction: {
                      type: "repair",
                      direction: dir,
                    },
                    path: path,
                  });

                  currentUnitClickedRef.current = null;
                  repairTilesContainer.destroy({ children: true });
                }
              });

              repairTilesContainer.addChild(repairTile);
            }
          }

          repairTilesContainer.zIndex = 999;
          pushMenu(interactiveContainer, repairTilesContainer);
          break;
        }

        case AvailableSubActions.Launch: {
          const clickableLaunchTilesContainer = new Container();
          clickableLaunchTilesContainer.name = "launchMissileClickableBox";

          for (let x = 0; x < match.map.width; x++) {
            for (let y = 0; y < match.map.height; y++) {
              const hoverableTile = tileConstructor([x, y], "#000000", 0);
              hoverableTile.eventMode = "static";
              hoverableTile.on("mouseenter", () => {
                //TODO render impact tiles
              });
              onPrimaryTap(hoverableTile, () => {
                if (currentUnitClickedRef.current !== null) {
                  const path = pathRef.current
                    ? pathRef.current
                    : [currentUnitClickedRef.current.data.position];

                  void sendAction({
                    type: "move",
                    subAction: {
                      type: "launchMissile",
                      targetPosition: [x, y],
                    },
                    path: path,
                  });

                  currentUnitClickedRef.current = null;
                }
              });

              clickableLaunchTilesContainer.addChild(hoverableTile);
            }
          }

          clickableLaunchTilesContainer.zIndex = 999;
          pushMenu(interactiveContainer, clickableLaunchTilesContainer);
          break;
        }

        case AvailableSubActions.Unload: {
          const unloadMenu = createUnloadMenu(
            match,
            player,
            newPosition,
            unit,
            currentUnitClickedRef,
            pathRef,
            interactiveContainer,
            spriteSheets,
            sendAction,
          );

          unloadMenu.zIndex = 999;
          pushMenu(interactiveContainer, unloadMenu);
          break;
        }

        case AvailableSubActions.Delete: {
          void sendAction({
            type: "delete",
            position: newPosition,
          });

          currentUnitClickedRef.current = null;
          break;
        }

        default: {
          if (subAction === undefined) {
            throw new Error(
              "Received undefined subAction from menu option that doesn't require further interaction: " +
                name,
            );
          }

          void sendAction({
            type: "move",
            subAction: subAction,
            path: pathRef.current ?? [newPosition],
          });

          //The currentUnitClicked has changed (moved, attacked, died), therefore, we delete the previous information as it is not accurate anymore
          //this also helps so when the screen resets, we dont have two copies of a unit
          currentUnitClickedRef.current = null;
          break;
        }
      }

      if (currentUnitClickedRef.current === null) {
        menuElement.parent.destroy({ children: true });
      }
    });

    menuElements.push(menuElement);
  }

  for (const { id, cost } of abilityOptions) {
    const label = `${getActiveAbilityLabel(id).toUpperCase()}${cost > 0 ? ` ${cost}` : ""}`;
    const row = createSubActionMenuElement(label, menuElements.length, width);

    const clearSelection = () => {
      currentUnitClickedRef.current = null;
      setMenuHelp(null);
    };

    if (id === "strafe") {
      row.on("pointerenter", () => mapContainer.addChild(renderStrafePreview(unit, path)));
      row.on("pointerleave", () =>
        mapContainer.getChildByName("strafePreview")?.destroy({ children: true }),
      );
    }

    onPrimaryTap(row, () => {
      mapContainer.getChildByName("strafePreview")?.destroy({ children: true });
      interactiveContainer.getChildByName("preAttackBox")?.destroy({ children: true });

      if (isTargetedAbility(id)) {
        setMenuHelp(
          `Choose a highlighted target for ${getActiveAbilityLabel(id)}. Right-click to go back.`,
        );
        pushMenu(
          interactiveContainer,
          renderStarcraftAbilityTargets(unit, path, id, sendAction, clearSelection),
        );
      } else {
        void sendAction({
          type: "move",
          path,
          subAction: { type: "starcraftAbility", abilityId: id },
        });
        clearSelection();
        row.parent.destroy({ children: true });
      }
    });
    menuElements.push(row);
  }

  const menuContainer = createInGameMenu(
    match,
    newPosition,
    menuElements.length * baseTileSize,
    width,
    menuElements,
  );
  menuContainer.name = "subActionMenu";
  return menuContainer;
}
