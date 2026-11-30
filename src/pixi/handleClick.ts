import type { Container } from "pixi.js";
import type { MutableRefObject } from "react";
import { throwIfCantMoveIntoUnit } from "shared/match-logic/events/handlers/move";
import { ownsResearchLab } from "shared/starcraft/research-purchase";
import type { MainAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { isSamePosition } from "shared/schemas/position";
import type { MatchWrapper } from "shared/wrappers/match";
import { isUnitProducingProperty } from "../shared/schemas/tile";
import type { PlayerInMatchWrapper } from "../shared/wrappers/player-in-match";
import type { UnitWrapper } from "../shared/wrappers/unit";
import { displayEnemyRange } from "./displayEnemyRange";
import { buildUnitMenu } from "./in-game-menus/buildUnitMenu";
import { researchMenu } from "./in-game-menus/researchMenu";
import subActionMenu from "./in-game-menus/subActionMenu";
import { createUnloadMenu } from "./in-game-menus/unloadSubactionMenu";
import { createTilesContainer } from "./interactiveTileFunctions";
import type { LoadedSpriteSheet } from "./load-spritesheet";
import { renderAttackTiles } from "./renderAttackTiles";
import type { PathNode } from "./show-pathing";
import { getAccessibleNodes, showPath, updatePath } from "./show-pathing";

export const handleClick = (
  clickPosition: Position,
  match: MatchWrapper,
  player: PlayerInMatchWrapper,
  mapContainer: Container,
  interactiveContainer: Container,
  currentUnitClickedRef: MutableRefObject<UnitWrapper | null>,
  moveTilesRef: MutableRefObject<Map<Position, PathNode> | null>,
  unitRangeShowRef: MutableRefObject<"attack" | "movement" | "vision">,
  pathRef: MutableRefObject<Position[] | null>,
  spriteSheets: LoadedSpriteSheet,
  sendAction: (action: MainAction) => Promise<void>,
  setMenuHelp: (message: string | null) => void,
  resetScreen: () => void,
  restoreMovement: MutableRefObject<(() => void) | null>,
) => {
  if (match.isStarcraft() && match.status !== "playing") {
    return;
  }

  //Check if there is a unit in the tile/position clicked
  const unitClicked = match.getUnit(clickPosition);

  //Check what tile is in the tile/position clicked
  const tileClicked = match.getTile(clickPosition);

  const isHachiSuperActive =
    player.data.COPowerState === "super-co-power" && player.data.coId.name === "hachi";
  const canTileBuildUnits =
    (tileClicked.type === "city" && isHachiSuperActive) || isUnitProducingProperty(tileClicked);

  if (currentUnitClickedRef.current === null && ownsResearchLab(player, clickPosition)) {
    resetScreen();
    const selectOccupant =
      unitClicked !== undefined &&
      unitClicked.data.isReady &&
      player.owns(unitClicked) &&
      player.data.hasCurrentTurn === true
        ? () => selectUnit(unitClicked)
        : undefined;
    interactiveContainer.addChild(
      researchMenu(player, clickPosition, sendAction, setMenuHelp, selectOccupant),
    );
    return;
  }

  //CHECK TO SEE IF WE CLICKED FACILITY
  if (
    !unitClicked &&
    player.owns(tileClicked) &&
    canTileBuildUnits &&
    match.getCurrentTurnPlayer().data.id === player.data.id &&
    currentUnitClickedRef.current === null
  ) {
    resetScreen();
    const buildMenu = buildUnitMenu(
      spriteSheets[player.data.army],
      match,
      player,
      clickPosition,
      sendAction,
    );

    if (buildMenu !== undefined) {
      interactiveContainer.addChild(buildMenu);
    }
  }

  //there is an currentUnitClickedRef and move tiles (the blue squares)
  // meaning the user has already clicked on a unit
  // so now we can process those movements
  else if (currentUnitClickedRef.current && moveTilesRef.current) {
    const currentUnit = currentUnitClickedRef.current;
    //flag to determine if we clicked on path
    let clickedOnPathFlag = false;

    for (const [pos] of moveTilesRef.current) {
      //we found the path / user clicked on a legal path
      if (isSamePosition(clickPosition, pos)) {
        const unitInTile = match.getUnit(clickPosition);

        let canUnitMoveIntoOther = false;

        if (unitInTile) {
          try {
            throwIfCantMoveIntoUnit(currentUnit, unitInTile);
            canUnitMoveIntoOther = true;
          } catch (_e) {}
        }

        const canMoveToTile =
          unitInTile === undefined || //empty tile
          isSamePosition(currentUnit.data.position, pos) || //same position
          (unitInTile?.player.data.slot === currentUnit.player.data.slot && canUnitMoveIntoOther); //join or load

        if (canMoveToTile) {
          if (match.isStarcraft()) {
            pathRef.current = updatePath(
              currentUnit,
              moveTilesRef.current,
              pathRef.current ?? [currentUnit.data.position],
              pos,
            );
          }

          restoreMovement.current = () => selectUnit(currentUnit);
          interactiveContainer.getChildByName("preAttackBox")?.destroy({ children: true });
          // display subaction menu next to unit in new position
          interactiveContainer.addChild(
            subActionMenu(
              match,
              player,
              pos,
              currentUnit,
              currentUnitClickedRef,
              pathRef,
              mapContainer,
              interactiveContainer,
              spriteSheets,
              sendAction,
              setMenuHelp,
            ),
          );
          moveTilesRef.current = null;
        } else {
          resetScreen();
        }

        clickedOnPathFlag = true;
        break;
      }
    }

    if (!clickedOnPathFlag) {
      //we clicked outside the path
      resetScreen();
    }
  } else if (unitClicked !== undefined) {
    selectUnit(unitClicked);
  } else {
    resetScreen();
  }

  function selectUnit(unitClicked: UnitWrapper) {
    resetScreen();

    //Do we own said unit and is it our turn?
    if (player.owns(unitClicked) && match.getCurrentTurnPlayer().data.id === player.data.id) {
      //if ready, create path move tiles...
      if (unitClicked.data.isReady) {
        currentUnitClickedRef.current = unitClicked;

        const passablePositions = getAccessibleNodes(match, unitClicked);
        const displayedPassableTiles = createTilesContainer(
          Array.from(passablePositions.keys()),
          "#43d9e4",
          999,
          "highlightedTiles",
        );

        moveTilesRef.current = passablePositions;
        mapContainer.addChild(displayedPassableTiles);

        interactiveContainer.addChild(
          renderAttackTiles(
            interactiveContainer,
            match,
            currentUnitClickedRef,
            spriteSheets,
            pathRef,
            mapContainer,
            sendAction,
          ),
        );
      }
      //if not ready but it's a transport with units and the rules allow to always unload...
      else if (
        unitClicked.isTransport() &&
        unitClicked.data.loadedUnit !== null &&
        !player.getVersionProperties().unloadOnlyAfterMove
      ) {
        //Show subaction menu of transport to drop off units
        currentUnitClickedRef.current = unitClicked;
        const unloadMenu = createUnloadMenu(
          match,
          player,
          clickPosition,
          unitClicked,
          currentUnitClickedRef,
          pathRef,
          interactiveContainer,
          spriteSheets,
          sendAction,
        );
        unloadMenu.zIndex = 999;
        interactiveContainer.addChild(unloadMenu);
      }
    }

    //TODO: We clicked on a unit we do not own OR its not our turn. Display unit movement/attack range/vision
    else {
      //show unit path/move/stuff

      mapContainer.addChild(displayEnemyRange(match, unitClicked, unitRangeShowRef));
    }
  }
};

export const handleHover = (
  hoverPosition: Position,
  range: Container,
  currentUnitClickedRef: MutableRefObject<UnitWrapper | null>,
  moveTilesRef: MutableRefObject<Map<Position, PathNode> | null>,
  pathRef: MutableRefObject<Position[] | null>,
  spriteSheets: LoadedSpriteSheet,
) => {
  const currentUnit = currentUnitClickedRef.current;
  const moveTiles = moveTilesRef.current;

  let hoveredMoveTile = false;

  if (moveTiles !== null) {
    for (const [key, _] of moveTiles) {
      if (isSamePosition(hoverPosition, key)) {
        hoveredMoveTile = true;
      }
    }
  }

  if (currentUnit != null && moveTiles != null && hoveredMoveTile) {
    const newPath = updatePath(
      currentUnit,
      moveTiles,
      pathRef.current ?? [currentUnit.data.position],
      hoverPosition,
    );
    pathRef.current = newPath;
    const arrows = showPath(spriteSheets, newPath);
    range.getChildByName("pathArrows")?.destroy({ children: true });
    range.addChild(arrows);
  }
};
